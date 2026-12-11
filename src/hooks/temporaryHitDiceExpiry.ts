import { SYSTEM_ID } from '#system';
import { endTemporaryHitDiceUpdates } from '#utils/actor/temporaryHitDice.js';
import { INITIATIVE_HIT_DICE_COMBAT_FLAG } from '#utils/combat/initiativeHitDice.js';
import { onRuleEvent } from './ruleEvents.js';

let registered = false;

interface HeroLike {
	type?: string;
	system?: { attributes?: { hitDice?: Record<string, never> } };
	getFlag?(scope: string, key: string): unknown;
	update(changes: Record<string, unknown>): Promise<unknown>;
}

/**
 * The Temporary Hit Dice a hero did not spend go away when its combat ends: the
 * combatants, and a hero that left the tracker after the combat gave the dice.
 */
export function registerTemporaryHitDiceExpiryHooks(): void {
	if (registered) return;
	registered = true;

	onRuleEvent('encounterEnd', ({ combat }) => {
		const heroes = new Set<HeroLike>();
		for (const combatant of combat.combatants.contents) {
			if (combatant.actor) heroes.add(combatant.actor as unknown as HeroLike);
		}
		for (const actor of (game.actors?.contents ?? []) as unknown as HeroLike[]) {
			if (actor.getFlag?.(SYSTEM_ID, INITIATIVE_HIT_DICE_COMBAT_FLAG) === combat.id)
				heroes.add(actor);
		}
		for (const hero of heroes) {
			if (hero.type !== 'character') continue;
			const updates = endTemporaryHitDiceUpdates(hero.system?.attributes?.hitDice ?? {});
			if (updates) void hero.update(updates);
		}
	});
}
