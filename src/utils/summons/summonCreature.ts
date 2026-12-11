import { SYSTEM_ID } from '#system';
import localize from '#utils/localize.js';
import pickTokenSpot from '../../canvas/pickTokenSpot.js';
import { grantCompanionControl } from '../companions/applyCompanionControl.js';
import {
	ACTIVE_SUMMONS_FLAG,
	type ActiveSummon,
	activeSummonsOf,
	decideAtCap,
	withoutSummon,
} from './activeSummons.js';
import type { SummonDefinition } from './summonRules.js';

interface SummonerActor {
	id?: string | null;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

interface SummonableActor {
	id?: string | null;
	prototypeToken?: { width?: number; height?: number };
	getTokenDocument?(data?: Record<string, unknown>): Promise<{ toObject(): object }>;
}

export interface SummonRequest {
	summoner: SummonerActor;
	definition: SummonDefinition;
	sourceUuid: string;
	sourceName: string;
	/** how many creatures this cast brings in */
	count: number;
}

function newId(): string {
	const randomID = (foundry.utils as { randomID?: () => string }).randomID;
	return randomID ? randomID() : crypto.randomUUID().replaceAll('-', '');
}

/** Takes a cast's creatures off the scene they stand on. */
async function removeCast(summon: ActiveSummon): Promise<void> {
	const scene = (game.scenes as unknown as { get?: (id: string) => any })?.get?.(summon.sceneId);
	if (!scene) return;
	const present = summon.tokenIds.filter((id: string) => scene.tokens?.get?.(id));
	if (present.length) await scene.deleteEmbeddedDocuments('Token', present);
}

/** Ends one cast: its creatures leave, and it stops counting against the cap. */
export async function endSummon(summoner: SummonerActor, summonId: string): Promise<void> {
	const summons = activeSummonsOf(summoner);
	const ending = summons.find((summon) => summon.id === summonId);
	if (!ending) return;

	await removeCast(ending);
	await summoner.setFlag?.(SYSTEM_ID, ACTIVE_SUMMONS_FLAG, withoutSummon(summons, summonId));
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
	if (!scene) {
		ui.notifications?.warn('NIMBLE.summons.noScene', { localize: true });
		return null;
	}

	const creature = (await fromUuid(definition.creatureUuid)) as SummonableActor | null;
	if (!creature?.getTokenDocument) {
		ui.notifications?.warn('NIMBLE.summons.noCreature', { localize: true });
		return null;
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

	const width = Number(creature.prototypeToken?.width ?? 1);
	const height = Number(creature.prototypeToken?.height ?? 1);
	const tokenIds: string[] = [];

	for (let placed = 0; placed < count; placed += 1) {
		const spot = await pickTokenSpot(width, height);
		if (!spot) break;

		const token = await creature.getTokenDocument({
			...spot,
			...(definition.rules.disposition
				? { disposition: dispositionValue(definition.rules.disposition) }
				: {}),
		});
		const [created] = await scene.createEmbeddedDocuments('Token', [token.toObject()]);
		const id = (created as { id?: string } | undefined)?.id;
		if (id) tokenIds.push(id);
	}

	if (!tokenIds.length) return null;

	const cast: ActiveSummon = {
		id: newId(),
		summonIdentifier: definition.identifier,
		sourceUuid,
		sourceName,
		creatureUuid: definition.creatureUuid,
		sceneId: scene.id ?? '',
		tokenIds,
		castAt: Number(game.time?.worldTime ?? 0),
	};

	await summoner.setFlag?.(SYSTEM_ID, ACTIVE_SUMMONS_FLAG, [...activeSummonsOf(summoner), cast]);
	await grantCompanionControl(definition.creatureUuid, summoner.id ?? '');

	return cast;
}

/** Not every summon is friendly: the Chaos table's aetherlings are hostile to the caster. */
function dispositionValue(disposition: string): number {
	const levels = CONST.TOKEN_DISPOSITIONS;
	if (disposition === 'hostile') return levels.HOSTILE;
	if (disposition === 'neutral') return levels.NEUTRAL;
	return levels.FRIENDLY;
}
