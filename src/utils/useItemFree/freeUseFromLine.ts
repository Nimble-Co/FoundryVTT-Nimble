import type { CardEvent, FreeUseAction } from '#types/cardEvent.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { hasRuleCharge } from '#utils/chargePool/ruleChargeGate.js';
import { cardEventText, replaceCardEvent } from '#utils/chat/cardEvents.js';
import { mayActHere } from '#utils/chat/cardOperations.js';
import type { LineCard } from '#utils/chat/lineClick.js';
import { cardAttackRollMode } from '#utils/rolls/cardAttackOutcome.js';
import { pickStepItem } from '#utils/useItemStep/pickStepItem.js';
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

/** The items the button can use: its items, or the spells that fit its tiers now. */
function itemsOf(action: FreeUseAction, holder: Holder | null) {
	if (!action.spells) return action.items;
	return spellsInTiers(holder, action.spells).map(({ system, name, img, uuid }) => ({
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
	if (action.spells && itemsOf(action, holder).length < 1) {
		const tiers = spellTiersText(action.spells);
		return cardEventText({ key: 'NIMBLE.chat.freeUse.noSpell', data: { tiers } });
	}
	const pool = action.free.chargePool;
	if (!pool) return null;
	return hasRuleCharge(holder as Actor | null, pool)
		? null
		: noChargeText(holder as Actor | null, pool);
}

const withState = (event: CardEvent, state: FreeUseAction['state']): CardEvent => ({
	...event,
	action: { ...(event.action as FreeUseAction), state },
});

/**
 * The click on the button of a free use: the player chooses the item, and uses it in its normal
 * window, with their targets and no action. A cancel leaves the button. Once used, the line says so
 * and the other lines of its Choose one name go away. True when the item was used.
 */
export async function freeUseFromLine(card: LineCard, event: CardEvent): Promise<boolean> {
	const action = event.action;
	if (action?.kind !== 'freeUse' || action.state !== 'waiting' || !card.id) return false;
	if (!canUseFreeLine(action)) return false;
	const holder = holderOf(action);
	if (!holder?.prepareItemUse) return false;
	const blocked = freeUseBlockedReason(action);
	if (blocked) {
		ui.notifications?.warn(blocked);
		return false;
	}
	const source = { uuid: holder.uuid, name: action.holderName, actor: holder };
	const item = await pickStepItem(source, { items: itemsOf(action, holder) }, []);
	if (!item) return false;

	const rollMode = action.sameRollMode ? cardAttackRollMode(card as never) : 0;
	let used = false;
	const use = await holder.prepareItemUse(item.id, {
		free: {
			...action.free,
			aimed: true,
			host: { cardId: card.id },
			...(rollMode ? { rollMode } : {}),
		},
		onUsed: () => {
			used = true;
		},
	});
	if (!use) return false;
	const using = withState(event, 'using');
	const marked = await replaceCardEvent(card as never, event.id, using, { ifState: 'waiting' });
	if (!marked) return false;
	try {
		await use.finish();
	} finally {
		const next = used ? withState(event, 'used') : event;
		await replaceCardEvent(card as never, event.id, next, { ifState: 'using' });
	}
	if (!used) return false;
	if (action.choice) await closeChoice(card as never, event.id, action.choice);
	return true;
}
