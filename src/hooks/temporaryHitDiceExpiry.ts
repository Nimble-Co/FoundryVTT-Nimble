import { endTemporaryHitDiceUpdates } from '#utils/actor/temporaryHitDice.js';
import { onRuleEvent } from './ruleEvents.js';

let registered = false;

/** The Temporary Hit Dice a hero did not spend go away when its combat ends. */
export function registerTemporaryHitDiceExpiryHooks(): void {
	if (registered) return;
	registered = true;

	onRuleEvent('encounterEnd', ({ combat }) => {
		for (const combatant of combat.combatants.contents) {
			const actor = combatant.actor as
				| { type?: string; system?: { attributes?: { hitDice?: Record<string, never> } } }
				| null
				| undefined;
			if (actor?.type !== 'character') continue;
			const updates = endTemporaryHitDiceUpdates(actor.system?.attributes?.hitDice ?? {});
			if (updates) void (actor as unknown as Actor.Implementation).update(updates);
		}
	});
}
