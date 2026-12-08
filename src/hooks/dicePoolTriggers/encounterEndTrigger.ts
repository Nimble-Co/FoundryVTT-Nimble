import { applyEncounterRefill } from '#utils/dicePool/dicePoolRefill.js';
import { onRuleEvent } from '../ruleEvents.js';

let registered = false;

/**
 * Fires the `encounterEnd` refill trigger for every character actor in a combat that just ended.
 * Pools that opt into `encounterEnd` (Oathsworn Judgment Dice: dice expended at end of encounter)
 * receive their refill entry's effect. Pools that don't opt in are untouched.
 */
export function registerEncounterEndTriggerHooks(): void {
	if (registered) return;
	registered = true;

	onRuleEvent('encounterEnd', ({ combat }) => {
		for (const combatant of combat.combatants.contents) {
			const actor = combatant.actor;
			if (!actor || actor.type !== 'character') continue;
			void applyEncounterRefill(actor as Actor.Implementation, 'encounterEnd');
		}
	});
}
