import type { NimbleCharacter } from '#documents/actor/character.js';
import { applyEffectToActor, payloadFromEffect } from '#utils/actor/applyEffectToActor.js';
import { firstItemEffect } from '#utils/actor/firstItemEffect.js';
import {
	consumeOnResolvedItemUse,
	validateItemChargeConsumption,
} from '#utils/chargePool/chargePoolConsume.js';
import { notifyChargeFailure } from '#utils/chargePool/notifyChargeFailure.js';
import { addBankedDamageReduction } from '#utils/damage/bankedDamageReduction.js';
import type { DicePoolConsumer } from '#utils/dicePool/dicePoolConsumers.js';
import { maximizePoolDie, setPoolFaces } from '#utils/dicePool/dicePoolRefill.js';
import { spendsChargesWithDice } from '#utils/dicePool/spendsChargesWithDice.js';
import { substituteSpendFormula } from '#utils/dicePool/substituteSpendFormula.js';
import localize from '#utils/localize.ts';
import { refuseUnusable, type UsedThing } from '#utils/transformation/refuseUnusable.js';
import { isResourceSpendingAutomationEnabled } from '../../settings/automationSettings.js';

export interface SpendablePool {
	id: string;
	label: string;
	faces: readonly number[];
}

export interface SpendDicePoolRequest {
	actor: NimbleCharacter;
	pool: SpendablePool;
	consumer: DicePoolConsumer;
	/** Indices into `pool.faces` that the player picked. */
	selectedIndices: Iterable<number>;
}

function chatMessageClass(): typeof ChatMessage {
	return (globalThis as unknown as { ChatMessage: typeof ChatMessage }).ChatMessage;
}

function spendFlavor(itemName: string, subLine: string): string {
	const headerLine = `<strong>${foundry.utils.escapeHTML(itemName)}</strong>`;
	return `${headerLine}<div class="nimble-dice-pool-spend-flavor">${subLine}</div>`;
}

/** Raise every picked die to the pool's highest face, leaving the pool size
 *  untouched, and report the before/after faces to chat. The raising itself is
 *  `maximizePoolDie`, shared with the activation-driven pool node, so both entry
 *  points stay in step. */
async function applyMaximizeOutcome(
	request: SpendDicePoolRequest,
	picked: number[],
): Promise<boolean> {
	const { actor, pool, consumer } = request;
	const result = await maximizePoolDie(actor, pool.id, picked.length, { indices: picked });
	if (!result.changed) return false;

	const changes = result.changes.map(({ from, to }) => `${from} → ${to}`);
	const subLine = foundry.utils.escapeHTML(
		localize('NIMBLE.dicePoolTracker.panel.useFeature.maximizedNote', {
			count: String(changes.length),
			label: pool.label,
			changes: changes.join(', '),
		}),
	);

	const ChatMessageCls = chatMessageClass();
	await ChatMessageCls.create({
		speaker: ChatMessageCls.getSpeaker({ actor }),
		content: spendFlavor(consumer.itemName, subLine),
	} as ChatMessage.CreateData);
	return true;
}

interface GivenEffect {
	name: string;
	transfer?: boolean;
	toObject(): Record<string, unknown>;
}

type TargetActor = Parameters<typeof applyEffectToActor>[0];

/** The first effect of the consumer's item that does not go on its owner. */
function effectToGive(
	actor: NimbleCharacter,
	consumer: DicePoolConsumer,
): { effect: GivenEffect; itemUuid: string } | null {
	const item = actor.items.get(consumer.itemId) as
		| { uuid: string; effects?: Iterable<GivenEffect> }
		| undefined;
	const effect = firstItemEffect(item);
	return item && effect ? { effect, itemUuid: item.uuid } : null;
}

function targetActors(): { actor: TargetActor; name: string }[] {
	return Array.from(game.user?.targets ?? []).flatMap((token) => {
		const target = (token as { actor?: TargetActor | null }).actor;
		return target ? [{ actor: target, name: target.name ?? '' }] : [];
	});
}

/**
 * The item's effect goes on each target, then the picked dice leave the pool. With no target, or
 * when no target takes the effect (it has one that lasts as long), nothing is spent.
 */
async function applyGiveEffect(
	request: SpendDicePoolRequest,
	spentFaces: number[],
	nextFaces: number[],
): Promise<boolean> {
	const { actor, pool, consumer } = request;
	const targets = targetActors();
	if (targets.length < 1) {
		ui.notifications?.warn(
			localize('NIMBLE.dicePoolTracker.panel.useFeature.giveEffectNoTarget', {
				name: consumer.itemName,
			}),
		);
		return false;
	}
	const given = effectToGive(actor, consumer);
	if (!given) {
		console.warn(`Nimble | ${consumer.itemName} has no effect to give.`);
		return false;
	}

	const payload = payloadFromEffect(given.effect, {
		itemUuid: given.itemUuid,
		user: actor as unknown as Parameters<typeof payloadFromEffect>[1]['user'],
	});
	const results = await Promise.allSettled(
		targets.map((target) => applyEffectToActor(target.actor, payload)),
	);
	const names = targets.flatMap((target, index) => {
		const result = results[index];
		if (result.status === 'rejected') console.error(result.reason);
		return result.status === 'fulfilled' && result.value && !result.value.stays
			? [target.name]
			: [];
	});
	if (names.length < 1) {
		ui.notifications?.warn(
			localize('NIMBLE.dicePoolTracker.panel.useFeature.giveEffectNotTaken', {
				name: given.effect.name,
			}),
		);
		return false;
	}
	await setPoolFaces(actor, pool.id, nextFaces);

	const lines = [
		localize('NIMBLE.dicePoolTracker.panel.useFeature.spentNote', {
			count: String(spentFaces.length),
			label: pool.label,
			faces: spentFaces.join(', '),
		}),
		localize('NIMBLE.dicePoolTracker.panel.useFeature.givenNote', {
			effect: given.effect.name,
			names: names.join(', '),
		}),
	];
	const ChatMessageCls = chatMessageClass();
	await ChatMessageCls.create({
		speaker: ChatMessageCls.getSpeaker({ actor }),
		content: spendFlavor(
			consumer.itemName,
			lines.map((line) => foundry.utils.escapeHTML(line)).join('<br />'),
		),
	} as ChatMessage.CreateData);
	return true;
}

/** The item of the consumer, when its charges are spent with the dice. */
function itemWithCharges({ actor, consumer }: SpendDicePoolRequest): Item | null {
	if (!isResourceSpendingAutomationEnabled()) return null;
	const item = (actor.items.get(consumer.itemId) ?? null) as Item | null;
	return spendsChargesWithDice(item) ? item : null;
}

/**
 * Use the picked dice of a rolled pool for one consumer. An item whose use only opens the dice
 * picker spends its charges here, once the dice are used. With too few charges, nothing is spent.
 */
export async function spendDicePool(request: SpendDicePoolRequest): Promise<void> {
	// A panel or a card from before a Form checks the item again.
	const used = request.actor.items.get(request.consumer.itemId) as UsedThing | undefined;
	if (refuseUnusable(request.actor, used ?? null)) return;
	const item = itemWithCharges(request);
	if (item) {
		const { failure } = validateItemChargeConsumption(item);
		if (failure) {
			notifyChargeFailure(request.consumer.itemName, failure);
			return;
		}
	}
	if (!(await useDice(request)) || !item) return;

	const { failure } = await consumeOnResolvedItemUse(item, { noRecovery: true });
	if (failure) notifyChargeFailure(request.consumer.itemName, failure);
}

/**
 * Uses the picked dice for the consumer and says whether they were used. A
 * `maximize` consumer raises the dice in place. A `giveEffect` consumer gives
 * its item's effect to each target. Any other consumer removes them from the
 * pool, rolls its effect formula with `@n` and `@sum`, banks the total for a
 * `damageReduction` effect, and posts the roll to chat.
 */
async function useDice(request: SpendDicePoolRequest): Promise<boolean> {
	const { actor, pool, consumer } = request;
	const picked = [...new Set(request.selectedIndices)].filter(
		(index) => index >= 0 && index < pool.faces.length,
	);
	if (picked.length < 1) return false;

	if (consumer.selectionOutcome === 'maximize') {
		return applyMaximizeOutcome(request, picked);
	}

	const pickedSet = new Set(picked);
	const spentFaces = pool.faces.filter((_, index) => pickedSet.has(index));
	const nextFaces = pool.faces.filter((_, index) => !pickedSet.has(index));

	if (consumer.effectType === 'giveEffect') {
		return applyGiveEffect(request, spentFaces, nextFaces);
	}

	await setPoolFaces(actor, pool.id, nextFaces);

	const substituted = substituteSpendFormula(
		consumer.effectFormula ?? '0',
		spentFaces.length,
		spentFaces.reduce((a, b) => a + b, 0),
	);
	const RollCls = (globalThis as unknown as { Roll: typeof Roll }).Roll;
	const effectRoll = new RollCls(substituted, actor.getRollData());
	await effectRoll.evaluate();

	if (consumer.effectType === 'damageReduction') {
		await addBankedDamageReduction(
			actor,
			effectRoll.total ?? 0,
			consumer.itemImg,
			consumer.itemName,
		);
	}

	let subLine = foundry.utils.escapeHTML(
		localize('NIMBLE.dicePoolTracker.panel.useFeature.spentNote', {
			count: String(spentFaces.length),
			label: pool.label,
			faces: spentFaces.join(', '),
		}),
	);
	if (consumer.effectType === 'damageReduction') {
		subLine += `<br />${foundry.utils.escapeHTML(localize('NIMBLE.dicePoolTracker.panel.useFeature.bankedReductionNote'))}`;
	}

	await effectRoll.toMessage({
		speaker: chatMessageClass().getSpeaker({ actor }),
		flavor: spendFlavor(consumer.itemName, subLine),
	} as Parameters<Roll['toMessage']>[0]);
	return true;
}
