import { SYSTEM_ID } from '#system';
import localize from '#utils/localize.js';
import pickTokenSpot from '../../canvas/pickTokenSpot.js';
import { flattenActivationEffects } from '../activationEffects.js';
import { grantCompanionControl } from '../companions/applyCompanionControl.js';
import { usePlacementAbilities } from '../companions/useNearbyOffer.js';
import {
	ACTIVE_SUMMONS_FLAG,
	type ActiveSummon,
	activeSummonsOf,
	decideAtCap,
	withoutSummon,
} from './activeSummons.js';
import { startSummonLifetime } from './summonLifetime.js';
import type { SummonDefinition, SummonDisposition, SummonPresence } from './summonRules.js';

/**
 * A token takes a square. An anchored spirit rides its summoner, an abstracted beast is never
 * on the map, and a narrative friend is not placed unless the player later chooses to.
 * An unset presence still asks for a square, because "not stated" is not "not placed".
 */
export function takesASquare(presence: SummonPresence | null | undefined): boolean {
	return (
		presence !== 'anchored' &&
		presence !== 'abstracted' &&
		presence !== 'none' &&
		presence !== 'optional'
	);
}

interface SummonerActor {
	id?: string | null;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

interface SummonableActor {
	id?: string | null;
	uuid?: string;
	prototypeToken?: { width?: number; height?: number };
	toObject?(): Record<string, unknown>;
	delete?(): Promise<unknown>;
	getTokenDocument?(data?: Record<string, unknown>): Promise<{ toObject(): object }>;
}

export interface SummonRequest
	extends Pick<ActiveSummon, 'usePools' | 'appliedDeltas' | 'upcastSteps' | 'manaSpent'> {
	summoner: SummonerActor;
	definition: SummonDefinition;
	sourceUuid: string;
	sourceName: string;
	/** how many creatures this cast brings in */
	count: number;
	deferPlacement?: Pick<PendingPlacement, 'messageId' | 'stepId' | 'origin' | 'extraDice'>;
	death?: ActiveSummon['death'];
}

function newId(): string {
	const randomID = (foundry.utils as { randomID?: () => string }).randomID;
	return randomID ? randomID() : crypto.randomUUID().replaceAll('-', '');
}

/** Drops this cast's tokens from every combat they were added to. */
async function removeFromInitiative(tokenIds: readonly string[]): Promise<void> {
	const combats =
		(game.combats as unknown as { contents?: Iterable<CombatLike> } | undefined)?.contents ?? [];
	for (const combat of combats) {
		const going = [...(combat.combatants ?? [])]
			.filter((combatant) => {
				const tokenId = combatant.tokenId ?? combatant.token?.id ?? '';
				return tokenId.length > 0 && tokenIds.includes(tokenId);
			})
			.map((combatant) => combatant.id)
			.filter((id): id is string => typeof id === 'string' && id.length > 0);
		if (going.length) await combat.deleteEmbeddedDocuments?.('Combatant', going);
	}
}

/** Deletes the world actors this cast created. The compendium creature stays. */
async function removeSummonedActors(actorIds: readonly string[]): Promise<void> {
	const actors = game.actors as unknown as { get?: (id: string) => SummonableActor | null };
	for (const id of actorIds) {
		const actor = actors?.get?.(id);
		if (actor) await actor.delete?.();
	}
}

/**
 * Takes a cast off the map, out of initiative, and deletes the actors created for it.
 * Initiative goes first: deleting the token can drop the combatant before we can name it.
 */
async function removeCast(summon: ActiveSummon): Promise<void> {
	await removeFromInitiative(summon.tokenIds);
	const scene = (game.scenes as unknown as { get?: (id: string) => any })?.get?.(summon.sceneId);
	if (scene) {
		const present = summon.tokenIds.filter((id: string) => scene.tokens?.get?.(id));
		if (present.length) await scene.deleteEmbeddedDocuments('Token', present);
	}
	await removeSummonedActors(summon.actorIds ?? []);
}

interface CombatLike {
	combatants?: Iterable<{ id?: string | null; tokenId?: string | null; token?: { id?: string } }>;
	deleteEmbeddedDocuments?(type: string, ids: string[]): Promise<unknown>;
}

/** Takes back the effect that was keeping the cast alive, when it still exists. */
async function removeLifetimeEffect(
	summoner: SummonerActor,
	effectId: string | null,
): Promise<void> {
	if (!effectId) return;
	const effects = (
		summoner as { effects?: { get?(id: string): { delete?(): Promise<unknown> } | undefined } }
	).effects;
	await effects?.get?.(effectId)?.delete?.();
}

/** Ends one cast: its creatures leave, and it stops counting against the cap. */
export async function endSummon(
	summoner: SummonerActor,
	summonId: string,
	fallenActorId?: string,
): Promise<void> {
	const summons = activeSummonsOf(summoner);
	const ending = summons.find((summon) => summon.id === summonId);
	if (!ending) return;

	if (fallenActorId && ending.actorIds && (ending.actorIds.length > 1 || ending.pendingPlacement)) {
		const index = ending.actorIds.indexOf(fallenActorId);
		if (index < 0) return;
		await removeCast({ ...ending, actorIds: [fallenActorId], tokenIds: [ending.tokenIds[index]] });
		const keep = activeSummonsOf(summoner).map((entry) =>
			entry.id !== summonId
				? entry
				: {
						...entry,
						count: entry.count - 1,
						actorIds: entry.actorIds?.filter((id) => id !== fallenActorId),
						tokenIds: entry.tokenIds.filter((id) => id !== ending.tokenIds[index]),
					},
		);
		await summoner.setFlag?.(SYSTEM_ID, ACTIVE_SUMMONS_FLAG, keep);
		return;
	}
	await removeCast(ending);
	if (ending.pendingPlacement) await recordPlacement(ending.pendingPlacement, 'dismissed');
	await removeLifetimeEffect(summoner, ending.lifetimeEffectId);
	// Deleting the lifetime effect can itself end this cast. Keep any newer casts.
	const current = activeSummonsOf(summoner);
	if (current.some((cast) => cast.id === summonId)) {
		await summoner.setFlag?.(SYSTEM_ID, ACTIVE_SUMMONS_FLAG, withoutSummon(current, summonId));
	}
}

/** "Until you use this again": this cast is that use. */
function endsOnRecast(definition: SummonDefinition): boolean {
	return definition.rules.endConditions.some(
		(moment) =>
			moment.kind === 'event' &&
			moment.event === 'useAgain' &&
			(moment.who ?? 'holder') === 'holder',
	);
}

async function confirmOverCap(overBy: number): Promise<boolean> {
	const DialogV2 = (
		foundry.applications?.api as {
			DialogV2?: { confirm?: (options: Record<string, unknown>) => Promise<unknown> };
		}
	)?.DialogV2;
	if (!DialogV2?.confirm) return true;
	return Boolean(
		await DialogV2.confirm({
			window: { title: localize('NIMBLE.summons.atCap.title') },
			content: `<p>${localize('NIMBLE.summons.atCap.over', { count: String(overBy) })}</p>`,
		}),
	);
}

/**
 * Brings a cast's creatures into play.
 *
 * Each creature is placed where the user puts it rather than dropped somewhere chosen for them:
 * where a summon stands is a decision, and several published summons turn on it. Returns the cast
 * that was recorded, or null when the user gave up partway or the cap refused it.
 */
export default async function summonCreature(request: SummonRequest): Promise<ActiveSummon | null> {
	const { summoner, definition, sourceUuid, sourceName, count } = request;
	const scene = canvas?.scene;
	const { presence, disposition } = definition.rules;
	const needsASquare = takesASquare(presence);
	const pending = needsASquare ? request.deferPlacement : undefined;
	if (!scene && !pending) {
		ui.notifications?.warn('NIMBLE.summons.noScene', { localize: true });
		return null;
	}

	const creature =
		needsASquare && !pending
			? ((await fromUuid(definition.creatureUuid)) as SummonableActor | null)
			: null;
	if (needsASquare && !pending && !creature?.getTokenDocument) {
		ui.notifications?.warn('NIMBLE.summons.noCreature', { localize: true });
		return null;
	}

	if (endsOnRecast(definition)) {
		for (const old of activeSummonsOf(summoner)) {
			if (old.summonIdentifier === definition.identifier) await endSummon(summoner, old.id);
		}
	}

	const summons = activeSummonsOf(summoner);
	const decision = decideAtCap(
		summons,
		definition.identifier,
		count,
		definition.resolvedMax,
		definition.rules.atCap,
	);

	if (decision.kind === 'blocked') {
		ui.notifications?.warn(
			localize('NIMBLE.summons.atCap.blocked', { count: String(decision.overBy) }),
		);
		return null;
	}
	if (decision.kind === 'ask' && !(await confirmOverCap(decision.overBy))) return null;

	for (const old of decision.replace) await endSummon(summoner, old.id);

	const placed =
		needsASquare && !pending && scene && creature
			? await placeTokens(scene, creature, disposition, count)
			: { tokenIds: [], actorIds: [], granted: [] };
	if (needsASquare && !pending && !placed.tokenIds.length) return null;

	const castId = newId();
	const cast: ActiveSummon = {
		id: castId,
		...(request.death ? { death: request.death } : {}),
		...(pending && {
			command: {
				commandMode: definition.rules.commandMode ?? null,
				commandCost: definition.rules.commandCost,
				commandsPerTurn: definition.rules.commandsPerTurn,
				controlInCombat: definition.rules.controlInCombat,
				turnTiming: definition.rules.turnTiming,
			},
		}),
		endConditions: definition.rules.endConditions,
		...(request.usePools ? { usePools: request.usePools } : {}),
		...(request.upcastSteps
			? { upcastSteps: request.upcastSteps, appliedDeltas: request.appliedDeltas }
			: {}),
		...(request.manaSpent !== undefined ? { manaSpent: request.manaSpent } : {}),
		summonIdentifier: definition.identifier,
		sourceUuid,
		sourceName,
		creatureUuid: definition.creatureUuid,
		presence: presence ?? null,
		count: needsASquare ? placed.tokenIds.length : count,
		...(pending ? { pendingPlacement: { ...pending, disposition, remaining: count } } : {}),
		sceneId: pending?.origin?.sceneId ?? scene?.id ?? '',
		tokenIds: placed.tokenIds,
		actorIds: placed.actorIds,
		lifetimeEffectId: await startSummonLifetime(
			summoner as never,
			castId,
			sourceName,
			definition.rules.endConditions,
		),
		castAt: Number(game.time?.worldTime ?? 0),
	};

	await summoner.setFlag?.(SYSTEM_ID, ACTIVE_SUMMONS_FLAG, [...activeSummonsOf(summoner), cast]);
	for (const uuid of placed.granted) await grantCompanionControl(uuid, summoner.id ?? '');
	if (placed.tokenIds.length) await usePlacementAbilities(summoner, placed.tokenIds);

	return cast;
}

type PendingPlacement = NonNullable<ActiveSummon['pendingPlacement']>;

async function recordPlacement(
	pending: PendingPlacement,
	status: 'placed' | 'dismissed',
): Promise<void> {
	if (!pending.messageId || !pending.stepId) return;
	const message = game.messages?.get?.(pending.messageId);
	if (message?.isOwner) {
		await message
			.update({ [`flags.${SYSTEM_ID}.summonPlacement.${pending.stepId}`]: status })
			.catch((error: unknown) => console.error(error));
	}
}

const placing = new Set<string>();

/** Resume the original cast from either the sheet or its chat card. */
export async function placePendingSummon(summoner: SummonerActor, id: string): Promise<void> {
	if (placing.has(id)) return;
	const current = () => activeSummonsOf(summoner).find((entry) => entry.id === id);
	const cast = current();
	const pending = cast?.pendingPlacement;
	if (!cast || !pending) return;
	const scene = canvas?.scene;
	if (!scene || ((cast.tokenIds.length || pending.origin) && scene.id !== cast.sceneId)) {
		ui.notifications?.warn('NIMBLE.summons.noScene', { localize: true });
		return;
	}
	placing.add(id);
	try {
		const creature = (await fromUuid(cast.creatureUuid)) as SummonableActor | null;
		if (!creature?.getTokenDocument) {
			ui.notifications?.warn('NIMBLE.summons.noCreature', { localize: true });
			return;
		}
		const placed = await placeTokens(
			scene,
			creature,
			pending.disposition,
			pending.remaining,
			pending,
			() =>
				canvas.scene?.id === scene.id &&
				current()?.pendingPlacement?.remaining === pending.remaining,
		);
		if (!placed.tokenIds.length) return;
		const latest = current();
		if (!latest?.pendingPlacement) return;
		const remaining = pending.remaining - placed.tokenIds.length;
		const updated: ActiveSummon = {
			...latest,
			sceneId: scene.id ?? '',
			count: latest.count + placed.tokenIds.length,
			tokenIds: [...latest.tokenIds, ...placed.tokenIds],
			actorIds: [...(latest.actorIds ?? []), ...placed.actorIds],
		};
		if (remaining) updated.pendingPlacement = { ...pending, remaining };
		else delete updated.pendingPlacement;
		await summoner.setFlag?.(
			SYSTEM_ID,
			ACTIVE_SUMMONS_FLAG,
			activeSummonsOf(summoner).map((entry) => (entry.id === id ? updated : entry)),
		);
		if (!remaining) await recordPlacement(pending, 'placed');
		for (const uuid of placed.granted) await grantCompanionControl(uuid, summoner.id ?? '');
		await usePlacementAbilities(summoner, placed.tokenIds);
	} finally {
		placing.delete(id);
	}
}

interface PlacedCreatures {
	tokenIds: string[];
	actorIds: string[];
	granted: string[];
}

/** Asks for a square per creature, and stops early when the user gives up. */
async function placeTokens(
	scene: {
		id?: string | null;
		createEmbeddedDocuments(type: string, data: object[]): Promise<unknown>;
	},
	creature: SummonableActor,
	disposition: SummonDisposition | null,
	count: number,
	pending?: PendingPlacement,
	stillPending?: () => boolean,
): Promise<PlacedCreatures> {
	const width = Number(creature.prototypeToken?.width ?? 1);
	const height = Number(creature.prototypeToken?.height ?? 1);
	const tokenIds: string[] = [];
	const actorIds: string[] = [];
	const granted: string[] = [];

	for (let index = 0; index < count; index += 1) {
		const spot = await pickTokenSpot(width, height);
		if (!spot || (stillPending && !stillPending())) break;

		const origin = pending?.origin;
		if (origin && origin.range !== null) {
			const grid = canvas.scene!.grid;
			if (origin.adjacentTo) {
				const { width: targetWidth, height: targetHeight } = origin.adjacentTo;
				const dx = (spot.x - origin.x) / grid.size;
				const dy = (spot.y - origin.y) / grid.size;
				const gap = Math.max(dx - targetWidth, -dx - width, dy - targetHeight, -dy - height);
				if (Math.abs(gap) > 0.001) {
					ui.notifications?.warn(localize('NIMBLE.summons.adjacent'));
					break;
				}
			} else if (grid.measurePath([origin, spot], {}).distance / grid.distance > origin.range) {
				ui.notifications?.warn(localize('NIMBLE.summons.tooFar', { range: String(origin.range) }));
				break;
			}
		}

		const summoned = await createSummonedActor(creature, pending?.extraDice);
		if (!summoned?.id || !summoned.getTokenDocument) {
			await summoned?.delete?.();
			ui.notifications?.warn('NIMBLE.summons.noCreature', { localize: true });
			break;
		}

		const token = await summoned.getTokenDocument({
			...spot,
			actorLink: true,
			...(disposition ? { disposition: dispositionValue(disposition) } : {}),
		});
		if (!token) {
			await summoned.delete?.();
			break;
		}

		const [created] = (await scene.createEmbeddedDocuments('Token', [token.toObject()])) as {
			id?: string;
		}[];
		if (!created?.id) {
			await summoned.delete?.();
			break;
		}

		tokenIds.push(created.id);
		actorIds.push(summoned.id);
		if (summoned.uuid) granted.push(summoned.uuid);
	}

	return { tokenIds, actorIds, granted };
}

/**
 * Copies the compendium creature into the world.
 *
 * A token made from the compendium document has no actor a player can open or be given. One world
 * actor per token keeps each creature's hit points its own.
 */
async function createSummonedActor(
	creature: SummonableActor,
	extraDice = 0,
): Promise<SummonableActor | null> {
	const source = creature.toObject?.();
	if (!source) return null;

	const data = foundry.utils.deepClone(source) as Record<string, unknown>;
	if (extraDice > 0 && Array.isArray(data.items)) {
		for (const item of data.items) {
			if (item.type !== 'monsterFeature' || item.system?.subtype !== 'action') continue;
			const damage = flattenActivationEffects(item.system.activation?.effects).find(
				(node) => node.type === 'damage',
			);
			if (typeof damage?.formula !== 'string') continue;
			damage.formula = damage.formula.replace(
				/\b(\d*)d(\d+)\b/i,
				(_die, count, faces) => `${Number(count || 1) + extraDice}d${faces}`,
			);
		}
	}
	delete data._id;
	delete data.folder;
	const prototype = (data.prototypeToken ?? {}) as Record<string, unknown>;
	data.prototypeToken = { ...prototype, actorLink: true };

	const created = await Actor.create(data as unknown as Actor.CreateData);
	return (created ?? null) as SummonableActor | null;
}

/** Not every summon is friendly: the Chaos table's aetherlings are hostile to the caster. */
function dispositionValue(disposition: string): number {
	const levels = CONST.TOKEN_DISPOSITIONS;
	if (disposition === 'hostile') return levels.HOSTILE;
	if (disposition === 'neutral') return levels.NEUTRAL;
	return levels.FRIENDLY;
}
