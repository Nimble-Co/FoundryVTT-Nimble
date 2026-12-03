import type { PreparedUse } from '#types/preparedUse.d.ts';
import { rulePoolState, useRuleCharge } from '#utils/chargePool/ruleChargeGate.js';
import localize from '#utils/localize.js';

interface ChargedOptions extends Record<string, unknown> {
	free?: { chargePool?: string };
	onUsed?: () => void;
}

/**
 * A use whose free use spends 1 charge of a pool: the finish spends it first, so of two open uses
 * only one gets the last charge, and gives it back when the item was not used.
 */
export async function prepareChargedUse(
	actor: Actor,
	options: ChargedOptions,
	prepare: (options: ChargedOptions) => Promise<PreparedUse | null>,
): Promise<PreparedUse | null> {
	const pool = options.free?.chargePool?.trim();
	if (!pool) return prepare(options);
	let used = false;
	const use = await prepare({
		...options,
		onUsed: () => {
			used = true;
			options.onUsed?.();
		},
	});
	if (!use) return null;
	return {
		...use,
		finish: async () => {
			let card: ChatMessage | null = null;
			const paid = await useRuleCharge(actor, pool, async () => {
				card = await use.finish();
				return used;
			});
			if (paid === null) {
				const label = rulePoolState(actor, pool)?.label ?? pool;
				ui.notifications?.warn(localize('NIMBLE.chat.freeUse.noCharge', { pool: label }));
			}
			return card;
		},
	};
}
