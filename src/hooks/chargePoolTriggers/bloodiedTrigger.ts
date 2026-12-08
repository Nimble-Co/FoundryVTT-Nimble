import { applyRecoveryToActorIfEligible } from '#utils/chargePool/chargePoolRecover.js';
import type { CharacterActorLike } from '#utils/chargePool/types.js';
import { onRuleEvent } from '../ruleEvents.js';

const bloodiedThisEncounter = new Map<string, Set<string>>();

let registered = false;

export function registerBloodiedTriggerHooks(): void {
	if (registered) return;
	registered = true;

	Hooks.on('combatStart', (combat: Combat) => {
		if (!combat.id) return;
		bloodiedThisEncounter.set(combat.id, new Set());
	});

	Hooks.on('deleteCombat', (combat: Combat) => {
		if (!combat.id) return;
		bloodiedThisEncounter.delete(combat.id);
	});

	onRuleEvent('bloodied', ({ actor }) => {
		const hero = actor as unknown as Actor.Implementation;
		if (hero.type !== 'character') return;

		const combat = game.combat;
		if (!combat?.started || !combat.id) return;

		const encounterBloodied = bloodiedThisEncounter.get(combat.id);
		if (!encounterBloodied || encounterBloodied.has(hero.id ?? '')) return;

		encounterBloodied.add(hero.id ?? '');
		void applyRecoveryToActorIfEligible(hero as CharacterActorLike, 'onBloodied');
	});
}
