import { SYSTEM_ID } from '#system';
import type {
	AttackerEffect,
	DefendOptionUse,
	DefendRecord,
	WholeRoundDefend,
} from '#types/defend.d.ts';
import { cardOf as findCard } from '#utils/chat/inlineUses.js';
import { ruleLabel, rulesOfType } from '../actor/actorRules.js';
import { CONDITION_REPLACED_OPTION } from '../actor/applyConditionToActor.js';
import { applyEffectHere, payloadFromEffect } from '../actor/applyEffectToActor.js';
import { itemEffectOf } from '../actor/itemEffectOf.js';
import { defineCardOperation } from '../chat/cardOperations.js';
import { queueCardWrite, runReaction } from '../chat/reactionRun.js';
import { giveBack } from '../cost/costLedger.js';
import { giveBackReactions } from '../incomingReactions/giveBackReactions.js';
import localize from '../localize.js';
import { defendChoiceText } from './defendOptions.js';
import { cardTakesDefends, damageAppliedTo, defendsOf } from './defendRecords.js';
import {
	EXTRA_DEFEND_FLAG,
	roundDefendEffectData,
	roundDefendEffectIds,
	roundMarkNow,
} from './defendRound.js';
import { addFullBlockLines } from './fullBlockLines.js';

type DefendRequest = Omit<DefendRecord, 'id' | 'armorApplies' | 'userId'> & {
	messageId: string;
	/** The Defend covers every attack on the hero until their own turn begins. */
	wholeRound: boolean;
};

/** An ally's option used on a hero's Defend (a reaction when an ally Defends). */
interface DefendAllyUse {
	messageId: string;
	defendId: string;
	use: DefendOptionUse;
	reminder: string;
}

type DefendCard = ChatMessage.Implementation & {
	system: { targets?: string[]; isMiss?: boolean; defends?: unknown; damageAppliedTo?: unknown };
};

function cardOf(messageId: string): DefendCard | null {
	return (findCard(messageId) as DefendCard | undefined) ?? null;
}

/** Why the GM refuses this Defend, or null when it can be written. */
export function defendRefusal(card: DefendCard | null, request: DefendRequest): string | null {
	if (!card || !cardTakesDefends(card.system)) return 'NIMBLE.chat.defend.refused.noCard';
	if (!(card.system.targets ?? []).includes(request.tokenUuid)) {
		return 'NIMBLE.chat.defend.refused.notTarget';
	}
	if (damageAppliedTo(card.system).has(request.tokenUuid)) {
		return 'NIMBLE.chat.defend.refused.applied';
	}
	if (defendsOf(card.system).some((record) => record.tokenUuid === request.tokenUuid)) {
		return 'NIMBLE.chat.defend.refused.already';
	}
	return null;
}

async function writeDefend(request: DefendRequest, userId: string): Promise<string | null> {
	const card = cardOf(request.messageId);
	const refusal = defendRefusal(card, request);
	if (refusal || !card) return refusal;

	const record: DefendRecord = {
		id: foundry.utils.randomID(),
		tokenUuid: request.tokenUuid,
		actorUuid: request.actorUuid,
		armor: Math.max(0, Math.floor(request.armor)),
		armorApplies: true,
		label: request.label,
		userId,
		combatantId: request.combatantId,
		actionsSpent: request.actionsSpent,
		reactionKeys: request.reactionKeys,
		outcome: request.outcome,
		armorBonus: Math.max(0, Math.floor(request.armorBonus)),
		options: request.options,
		reminders: request.reminders,
		attackerEffects: request.attackerEffects,
		way: request.way,
	};
	await card.update({
		'system.defends': [...defendsOf(card.system), record],
	} as Record<string, unknown>);
	await addFullBlockLines(card as never, record);
	await affectAttacker(card, record);
	await setRoundMarks(record, request);
	if (record.outcome === 'miss') await postMissDefense(card, record);
	return null;
}

/** Only the GM who accepted the Defend announces it, even for a remote player. */
async function postMissDefense(card: DefendCard, record: DefendRecord): Promise<void> {
	const actor = fromUuidSync(record.actorUuid) as
		| (Actor.Implementation & { rules?: unknown })
		| null;
	if (!actor) return;
	const rule = rulesOfType(actor, 'defendOption').find(
		(candidate) =>
			candidate.outcome === 'miss' &&
			record.options.some(
				(use) => use.itemUuid === candidate.parentDocument?.uuid && use.ruleId === candidate.id,
			),
	);
	if (!rule) return;
	const defendNote = defendChoiceText(actor, rule);
	if (!defendNote) return;
	await ChatMessage.create({
		author: record.userId,
		speaker: ChatMessage.getSpeaker({ actor }),
		whisper: card.whisper,
		blind: card.blind,
		type: 'reaction',
		system: {
			actorName: actor.name,
			actorType: actor.type,
			image: actor.img,
			permissions: actor.permission,
			rollMode: 0,
			reactionType: 'defend',
			armorValue: null,
			defendLabel: ruleLabel(rule),
			defendNote,
			targets: [],
		},
	} as unknown as ChatMessage.CreateData);
}

async function setRoundMarks(record: DefendRecord, request: DefendRequest): Promise<void> {
	const mark = roundMarkNow();
	const actor = fromUuidSync(record.actorUuid) as Actor.Implementation | null;
	if (!mark || !actor) return;
	if (record.way === 'extra') await actor.setFlag(SYSTEM_ID, EXTRA_DEFEND_FLAG, mark);
	if (!request.wholeRound) return;
	const whole: WholeRoundDefend = {
		...mark,
		label: record.label,
		armorBonus: record.armorBonus,
		outcome: record.outcome,
		messageId: request.messageId,
		recordId: record.id,
	};
	const older = roundDefendEffectIds(actor);
	if (older.length) {
		await actor.deleteEmbeddedDocuments('ActiveEffect', older, {
			[CONDITION_REPLACED_OPTION]: true,
		} as never);
	}
	const itemUuid = record.options.find((use) => use.label === record.label)?.itemUuid;
	const item = itemUuid ? (fromUuidSync(itemUuid) as { uuid?: string; img?: string } | null) : null;
	const data = roundDefendEffectData(whole, {
		name: record.label || localize('NIMBLE.chat.defend.confirmDefend'),
		img: item?.img ?? null,
		origin: item?.uuid ?? actor.uuid ?? null,
	});
	await actor.createEmbeddedDocuments('ActiveEffect', [data as never]);
}

/** A copy of each picked item effect goes on the attacker, with the item as its source. */
async function affectAttacker(card: DefendCard, record: DefendRecord): Promise<void> {
	if (record.attackerEffects.length < 1) return;
	const attacker = (card.constructor as typeof ChatMessage).getSpeakerActor(card.speaker);
	if (!attacker) return;
	await applyAttackerEffects(attacker, record.attackerEffects, record.actorUuid);
}

/**
 * Each item effect goes on the attacker. The item's actor, else the defender, is the user. With
 * `cardId`, the events of the new effect go on that card.
 */
export async function applyAttackerEffects(
	attacker: Actor.Implementation,
	effects: readonly AttackerEffect[],
	defenderUuid: string,
	apply: typeof applyEffectHere = applyEffectHere,
	cardId: string | null = null,
): Promise<void> {
	for (const { itemUuid, effectId } of effects) {
		const item = fromUuidSync(itemUuid) as Item.Implementation | null;
		const effect = itemEffectOf(item, effectId) as ActiveEffect.Implementation | null;
		if (!item || !effect) continue;
		const user = (item.actor ?? fromUuidSync(defenderUuid) ?? null) as never;
		const payload = payloadFromEffect(effect, { itemUuid, user });
		await apply(attacker as never, cardId ? { ...payload, cardId } : payload);
	}
}

async function writeAllyUse(request: DefendAllyUse): Promise<boolean> {
	const card = cardOf(request.messageId);
	if (!card) return false;
	const record = defendsOf(card.system).find((entry) => entry.id === request.defendId);
	if (!record || damageAppliedTo(card.system).has(record.tokenUuid)) return false;
	if (
		record.options.some(
			(use) => use.actorUuid === request.use.actorUuid && use.ruleId === request.use.ruleId,
		)
	) {
		return false;
	}
	const defends = defendsOf(card.system).map((entry) =>
		entry.id === record.id
			? {
					...entry,
					options: [...entry.options, request.use],
					reminders: request.reminder ? [...entry.reminders, request.reminder] : entry.reminders,
				}
			: entry,
	);
	await card.update({ 'system.defends': defends } as Record<string, unknown>);
	return true;
}

/** The request of a socket payload: the payload without its routing fields. */
function requestOf<T>(raw: Record<string, unknown>): T | null {
	const { type: _type, userId: _userId, ...request } = raw;
	return typeof request.messageId === 'string' && request.messageId ? (request as T) : null;
}

/**
 * Put an ally's option on a hero's Defend. The cost is paid before; a refused
 * write gives it back.
 */
export const requestDefendAllyUse = defineCardOperation<DefendAllyUse>({
	type: 'defendAllyUse',
	noGmKey: 'NIMBLE.chat.defend.refused.noGm',
	parse: (raw) => requestOf<DefendAllyUse>(raw),
	run: async (request, requester) => {
		const written = await runReaction({
			messageId: request.messageId,
			requester,
			lockKey: null,
			work: async () => {
				const done = await writeAllyUse(request);
				if (!done) await refundUses([request.use]);
				return done;
			},
		});
		return written === true;
	},
});

/**
 * Write a Defend to an attack card. A refused Defend gives back what it spent,
 * and the one who asked is told why.
 */
export const requestDefend = defineCardOperation<DefendRequest>({
	type: 'defendRequest',
	noGmKey: 'NIMBLE.chat.defend.refused.noGm',
	parse: (raw) => requestOf<DefendRequest>(raw),
	run: async (request, requester) => {
		const written = await runReaction({
			messageId: request.messageId,
			requester,
			lockKey: null,
			work: async ({ refuse }) => {
				const refused = await writeDefend(request, requester.userId);
				if (!refused) return true;
				await refundRefused(refused, request);
				refuse(refused);
				return false;
			},
		});
		return written === true;
	},
});

/** GM only: the "Armor applies" toggle of one Defend. */
export async function setDefendArmorApplies(
	messageId: string,
	defendId: string,
	armorApplies: boolean,
): Promise<void> {
	if (!game.user?.isGM) return;
	await queueCardWrite(messageId, async () => {
		const card = cardOf(messageId);
		if (!card) return;
		const defends = defendsOf(card.system).map((record) =>
			record.id === defendId ? { ...record, armorApplies } : record,
		);
		await card.update({ 'system.defends': defends } as Record<string, unknown>);
	});
}

/** GM only: take a Defend back and give back what it spent. */
export async function undoDefend(messageId: string, defendId: string): Promise<void> {
	if (!game.user?.isGM) return;
	await queueCardWrite(messageId, async () => {
		const card = cardOf(messageId);
		if (!card) return;
		const record = defendsOf(card.system).find((entry) => entry.id === defendId);
		if (!record || damageAppliedTo(card.system).has(record.tokenUuid)) return;
		await refundDefend(record);
		await card.update({
			'system.defends': defendsOf(card.system).filter((entry) => entry.id !== defendId),
		} as Record<string, unknown>);
	});
}

/** A refused Defend gives back what it spent, unless an earlier Defend of the hero holds it. */
async function refundRefused(refusal: string, request: DefendRequest): Promise<void> {
	if (refusal === 'NIMBLE.chat.defend.refused.already') return;
	const { messageId: _messageId, wholeRound: _wholeRound, ...record } = request;
	await refundDefend({ ...record, id: '', armorApplies: true, userId: '' });
}

export async function refundUses(uses: readonly DefendOptionUse[]): Promise<void> {
	for (const use of uses) {
		if (!use.cost || !use.paid) continue;
		const actor = fromUuidSync(use.actorUuid) as Actor.Implementation | null;
		if (actor) await giveBack(actor, { cost: use.cost, paid: use.paid });
	}
}

/** Take back the round marks this Defend set on its hero. */
async function clearRoundMarks(record: DefendRecord): Promise<void> {
	const actor = fromUuidSync(record.actorUuid) as Actor.Implementation | null;
	if (!actor) return;
	if (record.way === 'extra') await actor.unsetFlag(SYSTEM_ID, EXTRA_DEFEND_FLAG);
	const marks = roundDefendEffectIds(actor, record.id);
	if (marks.length) await actor.deleteEmbeddedDocuments('ActiveEffect', marks);
}

async function refundDefend(record: DefendRecord): Promise<void> {
	await refundUses(record.options);
	if (record.id) await clearRoundMarks(record);
	await giveBackReactions(record);
}
