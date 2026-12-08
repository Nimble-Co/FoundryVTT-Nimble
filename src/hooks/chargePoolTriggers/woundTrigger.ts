import { actorRules } from '#utils/actor/actorRules.js';
import { applyRecoveryToActorIfEligible } from '#utils/chargePool/chargePoolRecover.js';
import type { CharacterActorLike } from '#utils/chargePool/types.js';
import { onRuleEvent } from '../ruleEvents.js';

interface WoundMove {
	type?: string;
	trigger?: string;
	offerOnWound?: () => Promise<void>;
}

let registered = false;

export function registerWoundTriggerHooks(): void {
	if (registered) return;
	registered = true;

	onRuleEvent('woundsGained', async ({ actor, count }) => {
		if ((actor as { type?: string }).type !== 'character') return;
		for (let wound = 0; wound < count; wound++) {
			await applyRecoveryToActorIfEligible(actor as unknown as CharacterActorLike, 'onWound');
			for (const rule of actorRules<WoundMove>(actor as unknown as { rules?: unknown })) {
				if (rule?.type !== 'freeMove' || rule.trigger !== 'onWound') continue;
				await rule.offerOnWound?.();
			}
		}
	});
}
