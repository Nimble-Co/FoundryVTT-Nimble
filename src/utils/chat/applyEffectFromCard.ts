import { SYSTEM_ID } from '#system';
import type { CardEvent } from '#types/cardEvent.d.ts';
import type { EffectPayload } from '#types/effectPayload.d.ts';
import type { ApplyEffectNode, ApplyEffectSource, EffectNode } from '#types/effectTree.js';
import type { OfferCard } from '#types/movement.js';
import type { CardResourceCost } from '#types/resourceCost.d.ts';
import {
	type AppliedEffect,
	applyEffectToActor,
	payloadFromCondition,
	payloadFromEffect,
} from '#utils/actor/applyEffectToActor.js';
import { isLargerThan, type SizedCreature, sizeOf } from '#utils/actor/creatureSize.js';
import { heldActorFlags } from '#utils/actor/heldActor.js';
import { tempHpChoiceEvent } from '#utils/actor/tempHpChoice.js';
import type { ActorTransformationRefusal } from '#utils/actorTransformation/actorTransformationRefusal.js';
import { addCardEvents } from '#utils/chat/cardEvents.js';
import { resourceCostRollData } from '#utils/cost/itemResourceCosts.js';
import { cardSchemaHas } from '#utils/documents/cardSchemaHas.js';
import { keyedQueue } from '#utils/keyedQueue.js';
import { usedUpOf } from '#utils/lastsUntil/describeLastsUntil.js';
import { hasEscape } from '#utils/lastsUntil/escapeEffect.js';
import type { Moment } from '#utils/lastsUntil/momentReached.js';
import { raiseMoments } from '#utils/lastsUntil/raiseMoments.js';
import localize from '#utils/localize.js';
import { givesMove, offersWithAppliedRecord } from '#utils/movement/movementOffers.js';
import { queueMovementOfferWrite } from '#utils/movement/queueMovementOfferWrite.js';
import { statusOf } from '#utils/treeManipulation/conditionsToItemEffects.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import type { ItemActorTransformation } from '../../models/activeEffect/nimbleEffectChoices.js';
import { APPLIED_EFFECTS_FLAG, appliedRecord } from './appliedEffectsFlag.js';

interface CardItem {
	id?: string | null;
	uuid: string;
	name?: string | null;
	actor?: CardActor | null;
	effects?: { get(id: string): CardEffect | undefined };
}

interface CardEffect {
	name: string;
	uuid?: string | null;
	img?: string | null;
	system?: { lastsUntil?: Moment[]; escape?: { dc?: string; noDc?: boolean } };
	toObject(): Record<string, unknown>;
}

type CardActor = Parameters<typeof applyEffectToActor>[0] & {
	type: string;
	getRollData(): Record<string, unknown>;
};

export interface EffectCard {
	id?: string | null;
	flags?: Record<string, unknown>;
	system?: unknown;
	update(data: Record<string, unknown>): Promise<unknown>;
}

function cardFlags(card: EffectCard): {
	itemUuid?: string;
	actorId?: string;
} {
	return (card.flags?.[SYSTEM_ID] ?? {}) as never;
}

/** The item that was used for the card. */
export function cardItem(card: EffectCard): CardItem | null {
	const uuid = cardFlags(card).itemUuid;
	return uuid ? (fromUuidSync(uuid as never, { strict: false }) as CardItem | null) : null;
}

/** The creature that used the item of the card. */
export function cardUser(card: EffectCard): CardActor | null {
	const item = cardItem(card);
	if (item?.actor) return item.actor;
	const actorId = cardFlags(card).actorId;
	return actorId ? ((game.actors?.get(actorId) as unknown as CardActor | undefined) ?? null) : null;
}

/** The item that has the node's effect: the card's item, or the item the node names. */
function effectItem(card: EffectCard, node: ApplyEffectNode): CardItem | null {
	if (!node.effectItemUuid) return cardItem(card);
	return fromUuidSync(node.effectItemUuid as never, { strict: false }) as CardItem | null;
}

function nodeEffect(card: EffectCard, node: ApplyEffectNode): CardEffect | null {
	return node.effectId ? (effectItem(card, node)?.effects?.get(node.effectId) ?? null) : null;
}

/** What the card row shows; null when the item no longer has the effect. */
export function applyEffectSource(
	card: EffectCard,
	node: ApplyEffectNode,
): ApplyEffectSource | null {
	const effect = nodeEffect(card, node);
	if (effect) {
		return {
			name: effect.name,
			uuid: effect.uuid ?? null,
			img: effect.img ?? 'icons/svg/aura.svg',
			lastsUntil: raiseMoments(effect.system?.lastsUntil ?? [], node.momentRaises ?? []),
			usedUp: usedUpOf(effect.system),
			escape: hasEscape(effect.system),
		};
	}
	if (!node.condition) return null;
	return {
		...statusOf(node.condition),
		lastsUntil: raiseMoments(node.lastsUntil ?? [], node.momentRaises ?? []),
		escape: false,
	};
}

export function appliedEffects(card: EffectCard, nodeId: string): AppliedEffect[] | undefined {
	return appliedRecord<AppliedEffect>(card.flags, nodeId);
}

/** The card's own targets, not what the user has selected on the canvas now. */
export function cardTargets(card: EffectCard): CardActor[] {
	const uuids = (card.system as { targets?: string[] } | undefined)?.targets ?? [];
	return uuids
		.map(
			(uuid) =>
				(fromUuidSync(uuid as never, { strict: false }) as { actor?: CardActor } | null)?.actor,
		)
		.filter((actor): actor is CardActor => !!actor);
}

/** Every hero a player owns, and the user of the card. */
function heroesAndUser(card: EffectCard): CardActor[] {
	const heroes = [...((game.actors ?? []) as Iterable<unknown>)].filter(
		(actor) =>
			(actor as { type?: string }).type === 'character' &&
			(actor as { hasPlayerOwner?: boolean }).hasPlayerOwner === true,
	) as CardActor[];
	const user = cardUser(card);
	if (!user || heroes.some((hero) => hero.uuid === user.uuid)) return heroes;
	return [user, ...heroes];
}

/** The creatures a step of the card goes to: its user, the card's targets, or every hero. */
export function stepRecipients(
	card: EffectCard,
	node: { recipient: string; largestTargetSize?: string | null },
): CardActor[] {
	if (node.recipient === 'heroes') return heroesAndUser(card);
	if (node.recipient !== 'self') {
		const largest = node.largestTargetSize ?? null;
		return cardTargets(card).filter(
			(target) => !isLargerThan(sizeOf(target as SizedCreature), largest),
		);
	}
	const user = cardUser(card);
	return user ? [user] : [];
}

/** What the use of the card spent and sacrificed, as its card records it. */
function cardCosts(card: EffectCard): CardResourceCost[] {
	const costs = (card.system as { costs?: unknown } | undefined)?.costs;
	return Array.isArray(costs) ? (costs as CardResourceCost[]) : [];
}

/**
 * A transformation whose user chose its creature turns every recipient into that creature, and
 * gives each one the features that the user chose.
 */
function withUserChoices(
	payload: EffectPayload,
	{ formCreature, formFeatures }: Pick<ApplyEffectNode, 'formCreature' | 'formFeatures'>,
): EffectPayload {
	const settings = (
		payload.data.system as { transformation?: ItemActorTransformation | null } | undefined
	)?.transformation;
	if (!settings) return payload;
	if (formCreature) Object.assign(settings, { creatureChoice: 'one', creature: formCreature });
	if (formFeatures && settings.features) settings.features.chosen = [...formFeatures];
	return payload;
}

function payloadOf(card: EffectCard, node: ApplyEffectNode): EffectPayload | null {
	const user = cardUser(card);
	const effect = nodeEffect(card, node);
	if (effect) {
		const itemUuid = effectItem(card, node)?.uuid ?? null;
		return withUserChoices(
			payloadFromEffect(effect, {
				itemUuid,
				user,
				raises: { rules: node.ruleRaises, moments: node.momentRaises },
				useData: { cost: resourceCostRollData(cardCosts(card)) },
			}),
			node,
		);
	}
	if (!node.condition) return null;
	const lastsUntil = raiseMoments(node.lastsUntil ?? [], node.momentRaises ?? []);
	return payloadFromCondition(node.condition, lastsUntil, {
		itemUuid: cardItem(card)?.uuid ?? null,
		actorUuid: user?.uuid ?? null,
		systemFlags: conditionUsesHeld(node.condition) ? heldActorFlags(user?.uuid) : null,
	});
}

function conditionUsesHeld(conditionId: string): boolean {
	const moments = CONFIG.NIMBLE.conditionLastsUntil?.[conditionId] ?? [];
	return moments.some((moment) => moment.who === 'held');
}

/** The temp healing node of the card that an Apply Effect node gives, when it has a roll. */
export function linkedTempHealing(
	card: EffectCard,
	node: Pick<ApplyEffectNode, 'tempHealingNodeId'>,
): { id: string; total: number } | null {
	if (!node.tempHealingNodeId) return null;
	const tree = (card.system as { activation?: { effects?: EffectNode[] } } | undefined)?.activation
		?.effects;
	const healing = flattenEffectsTree(tree ?? []).find(
		(entry) => entry.id === node.tempHealingNodeId,
	);
	if (healing?.type !== 'healing' || healing.healingType !== 'tempHealing') return null;
	const total = Number(healing.roll?.total);
	return Number.isFinite(total) ? { id: healing.id, total } : null;
}

/** An Apply Effect node of the card gives this temp healing: the healing node has no button of its own. */
export function givenByAnEffect(card: EffectCard, healingNodeId: string): boolean {
	const tree = (card.system as { activation?: { effects?: EffectNode[] } } | undefined)?.activation
		?.effects;
	return flattenEffectsTree(tree ?? []).some(
		(entry) => entry.type === 'applyEffect' && entry.tempHealingNodeId === healingNodeId,
	);
}

/** A line that says which targets did not transform, and why. */
function actorTransformRefusedEvent(
	reason: ActorTransformationRefusal,
	{ names, uuids }: RefusedCreatures,
	at = Date.now(),
): CardEvent {
	return {
		id: `formRefused.${reason}.${at}`,
		kind: 'formRefused',
		icon: 'fa-solid fa-paw',
		text: { key: `NIMBLE.chat.applyEffect.notOn.${reason}`, data: { names: names.join(', ') } },
		...(uuids.length ? { about: uuids } : {}),
		at,
	};
}

/** The creatures a Form did not go on, for one reason. */
interface RefusedCreatures {
	names: string[];
	uuids: string[];
}

function warnTempHpKept(name: string, refused: { temp: number; amount: number }): void {
	ui.notifications?.warn(
		localize('NIMBLE.healingTypes.tempHealingNotGranted', {
			name,
			temp: String(refused.temp),
			amount: String(refused.amount),
		}),
	);
}

const appliedPath = (nodeId: string) => `flags.${SYSTEM_ID}.${APPLIED_EFFECTS_FLAG}.${nodeId}`;

/** What the record keeps of an application: not the "At N stacks" effect, the copies it replaced, or a temp HP refusal. */
function recordEntry(applied: AppliedEffect): AppliedEffect {
	const {
		tempHpRefused: _tempHpRefused,
		stackReached: _reached,
		replaced: _replaced,
		refused: _actorTransformRefused,
		...entry
	} = applied;
	return entry;
}

/** Writes the record of the node, and with it the card's Movement Offers when the node gives a move. */
async function writeRecord(
	card: EffectCard,
	nodeId: string,
	record: readonly AppliedEffect[],
): Promise<void> {
	const changes = { [appliedPath(nodeId)]: record };
	const offerCard = card as EffectCard & OfferCard;
	if (!cardSchemaHas(offerCard.type ?? '', 'movementOffers') || !givesMove(offerCard, nodeId)) {
		await card.update(changes);
		return;
	}
	await queueMovementOfferWrite(() =>
		card.update({
			...changes,
			'system.movementOffers': offersWithAppliedRecord(offerCard, nodeId, record),
		}),
	);
}

const records = keyedQueue();
const recordKey = (card: EffectCard, nodeId: string) => `${card.id ?? ''}.${nodeId}`;

/**
 * Adds creatures that took the node's effect another way (a rule of the attack) to its record,
 * so the step shows them and its button does not apply the effect again. Adds run one at a time.
 */
export function recordAppliedEffects(
	card: EffectCard,
	nodeId: string,
	applied: readonly AppliedEffect[],
): Promise<void> {
	const taken = applied.filter((entry) => !entry.refused);
	if (taken.length < 1) return Promise.resolve();
	return records.run(recordKey(card, nodeId), async () => {
		const record = [...(appliedEffects(card, nodeId) ?? []), ...taken.map(recordEntry)];
		await writeRecord(card, nodeId, record);
	});
}

/**
 * Puts the node's effect on the card's targets, or on its user, and records who took it. Given
 * `recipients` (a save's saver), it puts it on them and adds them to the record. Gives what each
 * creature that took it got, with what the record does not keep (the "At N stacks" effect, the copies it replaced).
 */
export async function applyEffectFromCard(
	card: EffectCard,
	node: ApplyEffectNode,
	options: { recipients?: CardActor[] } = {},
): Promise<AppliedEffect[]> {
	const base = payloadOf(card, node);
	if (!base) return [];
	const payload = {
		...base,
		tempHp: linkedTempHealing(card, node)?.total ?? null,
		cardId: (card as { id?: string | null }).id ?? null,
	};
	const recipients = options.recipients ?? stepRecipients(card, node);
	const results = await Promise.allSettled(
		recipients.map((actor) => applyEffectToActor(actor, payload)),
	);
	const applied: AppliedEffect[] = [];
	const taken: AppliedEffect[] = [];
	const lines: CardEvent[] = [];
	const refused = new Map<ActorTransformationRefusal, RefusedCreatures>();
	results.forEach((result, index) => {
		if (result.status === 'rejected') console.error(result.reason);
		else if (result.value?.refused) {
			const { names, uuids } = refused.get(result.value.refused) ?? { names: [], uuids: [] };
			const uuid = (recipients[index] as { uuid?: string | null } | undefined)?.uuid;
			refused.set(result.value.refused, {
				names: [...names, result.value.actorName],
				uuids: uuid ? [...uuids, uuid] : uuids,
			});
		} else if (result.value) {
			const { tempHpRefused } = result.value;
			const entry = recordEntry(result.value);
			const holder = recipients[index] as { uuid?: string | null; name?: string | null };
			if (tempHpRefused && holder?.uuid) {
				lines.push(
					tempHpChoiceEvent(
						{ uuid: holder.uuid, name: holder.name },
						tempHpRefused,
						entry.effectUuid,
					),
				);
			}
			applied.push(entry);
			taken.push(result.value);
		}
	});
	lines.push(...[...refused].map(([reason, names]) => actorTransformRefusedEvent(reason, names)));
	if (lines.length && !(await addCardEvents(card as never, lines))) {
		for (const line of lines) {
			if (line.kind === 'formRefused') {
				ui.notifications?.warn(localize(line.text.key, line.text.data as Record<string, string>));
			}
			if (line.action?.kind !== 'tempHpChoice') continue;
			warnTempHpKept(line.action.holderName, { temp: line.action.had, amount: line.action.amount });
		}
	}
	if (!applied.length) {
		if (refused.size) return [];
		if (options.recipients) return [];
		const name = applyEffectSource(card, node)?.name ?? '';
		ui.notifications?.info(localize('NIMBLE.chat.applyEffect.noneTook', { name }));
		return [];
	}
	await records.run(recordKey(card, node.id), () => {
		const record = options.recipients
			? [...(appliedEffects(card, node.id) ?? []), ...applied]
			: applied;
		return writeRecord(card, node.id, record);
	});
	return taken;
}

/** Takes one creature's entry out of the record of the node, as a taken-back application. */
export async function forgetAppliedEffect(
	card: EffectCard,
	nodeId: string,
	effectUuid: string,
): Promise<void> {
	await records.run(recordKey(card, nodeId), async () => {
		const record = [...(appliedEffects(card, nodeId) ?? [])];
		const index = record.findIndex((entry) => entry.effectUuid === effectUuid);
		if (index < 0) return;
		record.splice(index, 1);
		await writeRecord(card, nodeId, record);
	});
}
