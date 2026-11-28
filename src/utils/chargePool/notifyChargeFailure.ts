import localize from '#utils/localize.js';
import type { validateItemChargeConsumption } from './chargePoolConsume.js';

type ChargeValidationFailure = NonNullable<
	ReturnType<typeof validateItemChargeConsumption>['failure']
>;

export function notifyChargeFailure(itemName: string, failure: ChargeValidationFailure): void {
	if (failure.code === 'conflictingConsumers') {
		ui.notifications?.error(
			localize('NIMBLE.charges.notifications.conflictingConsumers', {
				item: itemName,
				pool: failure.poolLabel,
			}),
		);
		return;
	}

	if (failure.code === 'unofferableSpend') {
		ui.notifications?.error(
			localize('NIMBLE.charges.notifications.unofferableSpend', {
				item: itemName,
				pool: failure.poolLabel,
			}),
		);
		return;
	}

	if (failure.code === 'usedThisTurn') {
		ui.notifications?.error(
			localize('NIMBLE.charges.notifications.usedThisTurn', { item: itemName }),
		);
		return;
	}

	if (failure.code === 'poolMissing') {
		ui.notifications?.error(
			localize('NIMBLE.charges.notifications.poolMissing', {
				item: itemName,
				pool: failure.poolLabel,
			}),
		);
		return;
	}

	ui.notifications?.error(
		localize('NIMBLE.charges.notifications.insufficient', {
			item: itemName,
			pool: failure.poolLabel,
			required: String(failure.required),
			available: String(failure.available),
		}),
	);
}
