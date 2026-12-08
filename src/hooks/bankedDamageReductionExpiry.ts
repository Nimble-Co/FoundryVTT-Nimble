import { clearBankedDamageReduction } from '#utils/damage/bankedDamageReduction.js';
import { onRuleEvent } from './ruleEvents.js';

let registered = false;

/**
 * A banked one-shot damage reduction is spent in reaction to a single attack;
 * a bank that was never consumed (the GM voided the hit, or forgot to apply)
 * must not survive the encounter. Clears every combatant's bank when a combat
 * ends. Banks created outside combat are untouched (no combat ever ends for them).
 */
export function registerBankedDamageReductionExpiryHooks(): void {
	if (registered) return;
	registered = true;

	onRuleEvent('encounterEnd', ({ combat }) => {
		for (const combatant of combat.combatants.contents) {
			const actor = combatant.actor;
			if (actor) void clearBankedDamageReduction(actor as Actor.Implementation);
		}
	});
}
