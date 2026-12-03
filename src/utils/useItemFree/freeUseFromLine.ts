import type { CardEvent, FreeUseAction } from '#types/cardEvent.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { hasRuleCharge, rulePoolState } from '#utils/chargePool/ruleChargeGate.js';
import { replaceCardEvent } from '#utils/chat/cardEvents.js';
import { mayActHere } from '#utils/chat/cardOperations.js';
import type { LineCard } from '#utils/chat/lineClick.js';
import localize from '#utils/localize.js';
import { pickStepItem } from '#utils/useItemStep/pickStepItem.js';
import { closeChoice } from './closeChoice.js';

type Holder = StepActor & { uuid: string; name?: string | null };

const holderOf = (action: FreeUseAction) =>
	fromUuidSync(action.holderUuid as never, { strict: false }) as Holder | null;

/** The owner of the creature, or a GM, uses the line. */
export function canUseFreeLine(action: FreeUseAction): boolean {
	return mayActHere(action.holderUuid);
}

/** Why the button cannot be used now: its pool has no charge left. Null when it can. */
export function freeUseBlockedReason(action: FreeUseAction): string | null {
	const pool = action.free.chargePool;
	if (!pool) return null;
	const holder = holderOf(action);
	if (hasRuleCharge(holder as never, pool)) return null;
	const label = rulePoolState(holder as never, pool)?.label ?? pool;
	return localize('NIMBLE.chat.freeUse.noCharge', { pool: label });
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
	const item = await pickStepItem(source, action, []);
	if (!item) return false;

	let used = false;
	const use = await holder.prepareItemUse(item.id, {
		free: { ...action.free, aimed: true, host: { cardId: card.id } },
		...(action.noTempHp ? { noTempHp: true } : {}),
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
