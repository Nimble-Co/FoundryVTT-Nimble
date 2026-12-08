import { applyRecoveryToActorIfEligible } from '#utils/chargePool/chargePoolRecover.js';
import type { CharacterActorLike } from '#utils/chargePool/types.js';
import { onRuleEvent } from '../ruleEvents.js';

let registered = false;

export function registerHealedTriggerHooks(): void {
	if (registered) return;
	registered = true;

	onRuleEvent('healed', ({ actor }) => {
		if ((actor as { type?: string }).type !== 'character') return;
		void applyRecoveryToActorIfEligible(actor as unknown as CharacterActorLike, 'onHealed');
	});
}
