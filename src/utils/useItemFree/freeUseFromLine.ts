import type { CardEvent, FreeUseAction } from '#types/cardEvent.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { refuseUnusable, usedItemAt } from '#utils/actorTransformation/refuseUnusable.js';
import { hasRuleCharge } from '#utils/chargePool/ruleChargeGate.js';
import { cardEventText, replaceCardEvent } from '#utils/chat/cardEvents.js';
import { mayActHere } from '#utils/chat/cardOperations.js';
import { isInlineUse } from '#utils/chat/inlineUses.js';
import type { LineCard } from '#utils/chat/lineClick.js';
import { cardAttackRollMode } from '#utils/rolls/cardAttackOutcome.js';
import { pickStepItem } from '#utils/useItemStep/pickStepItem.js';
import { prepareStepItemUse } from '#utils/useItemStep/spellCopy.js';
import { closeChoice } from './closeChoice.js';
import { noChargeText } from './noChargeText.js';
import { spellsInTiers, spellTiersText } from './spellsInTiers.js';

type Holder = StepActor & { uuid: string; name?: string | null };

const holderOf = (action: FreeUseAction) =>
	fromUuidSync(action.holderUuid as never, { strict: false }) as Holder | null;

/** The owner of the creature, or a GM, uses the line. */
export function canUseFreeLine(action: FreeUseAction): boolean {
	return mayActHere(action.holderUuid);
}

/** The item whose rule made the line: the last rule that led to it, or the item of its effect. */
function sourceItemUuid(action: FreeUseAction): string | null {
	const key = action.free.causedBy?.at(-1);
	if (!key) return null;
	const parent = key.slice(0, key.lastIndexOf(':'));
	const item = parent.match(/^(.*\.Item\.[^.]+)\.ActiveEffect\./);
	return item ? item[1] : parent;
}

/** The items the button can use: its items, or the spells that fit its tiers now. */
function itemsOf(action: FreeUseAction, holder: Holder | null) {
	if (!action.spellTiers) return action.items;
	const ignoresUnlockedTier = action.free.of.includes('unlockedTier');
	const options = { ignoresUnlockedTier, schools: action.spellSchools };
	return spellsInTiers(holder, action.spellTiers, options).map(({ system, name, img, uuid }) => ({
		identifier: system?.identifier ?? '',
		name,
		img: img ?? null,
		uuid,
	}));
}

/**
 * Why the button cannot be used now: no spell fits its tiers, or its pool has no charge left. Null
 * when it can.
 */
export function freeUseBlockedReason(action: FreeUseAction): string | null {
	const holder = holderOf(action);
	if (action.spellTiers && itemsOf(action, holder).length < 1) {
		const tiers = spellTiersText(action.spellTiers);
		return cardEventText({ key: 'NIMBLE.chat.freeUse.noSpell', data: { tiers } });
	}
	const pool = action.free.chargePool;
	if (!pool) return null;
	const actor = holder as Actor | null;
	return hasRuleCharge(actor, pool) ? null : noChargeText(actor, pool);
}

const withState = (event: CardEvent, state: FreeUseAction['state']): CardEvent => ({
	...event,
	action: { ...(event.action as FreeUseAction), state },
});

/**
 * The click on the button of a free use: the player chooses the item, and uses it in its normal
 * window, with their targets and no action. A cancel leaves the button. Once used, the line says so
 * and heads the Inline Use, and the other lines of its Choose one name go away. True when the item
 * was used.
 */
export async function freeUseFromLine(card: LineCard, event: CardEvent): Promise<boolean> {
	const action = event.action;
	if (action?.kind !== 'freeUse' || action.state !== 'waiting' || !card.id) return false;
	if (!canUseFreeLine(action)) return false;
	const holder = holderOf(action);
	if (!holder?.prepareItemUse) return false;
	// A line from before a Form checks its feature again.
	if (refuseUnusable(null, usedItemAt(sourceItemUuid(action)))) return false;
	const blocked = freeUseBlockedReason(action);
	if (blocked) {
		ui.notifications?.warn(blocked);
		return false;
	}
	const source = { uuid: holder.uuid, name: action.holderName, actor: holder };
	const items = itemsOf(action, holder);
	const { notCurrentForm, copyIfNotOwned } = action;
	const item = await pickStepItem(source, { items, notCurrentForm, copyIfNotOwned }, []);
	if (!item) return false;

	let used = false;
	const use = await prepareStepItemUse(holder, item, {
		free: {
			...action.free,
			aimed: true,
			host: { cardId: card.id },
			lineId: event.id,
			...(action.sameRollMode ? { rollMode: cardAttackRollMode(card as never) } : {}),
		},
		onUsed: () => {
			used = true;
		},
	});
	if (!use) return false;
	const using = withState(event, 'using');
	const marked = await replaceCardEvent(card as never, event.id, using, { ifState: 'waiting' });
	if (!marked) return false;
	let made: unknown = null;
	try {
		made = await use.finish();
	} finally {
		const useId = isInlineUse(made) ? (made as { id: string }).id : null;
		const next = used ? { ...withState(event, 'used'), ...(useId ? { useId } : {}) } : event;
		await replaceCardEvent(card as never, event.id, next, { ifState: 'using' });
	}
	if (!used) return false;
	if (action.choice) await closeChoice(card as never, event.id, action.choice);
	return true;
}
