import { endTemporaryHitDiceUpdates } from '#utils/actor/temporaryHitDice.js';
import { combatFlagHolders } from '#utils/combat/combatFlagHolders.js';
import { INITIATIVE_HIT_DICE_COMBAT_FLAG } from '#utils/combat/initiativeHitDice.js';
import { onRuleEvent } from './ruleEvents.js';

let registered = false;

interface HeroLike {
	type?: string;
	system?: { attributes?: { hitDice?: Record<string, never> } };
	update(changes: Record<string, unknown>): Promise<unknown>;
}

/** The Temporary Hit Dice a hero did not spend go away when the combat that gave them ends. */
export function registerTemporaryHitDiceExpiryHooks(): void {
	if (registered) return;
	registered = true;

	onRuleEvent('encounterEnd', ({ combat }) => {
		if (!combat.id) return;
		for (const hero of combatFlagHolders(
			INITIATIVE_HIT_DICE_COMBAT_FLAG,
			combat.id,
		) as HeroLike[]) {
			if (hero.type !== 'character') continue;
			const updates = endTemporaryHitDiceUpdates(hero.system?.attributes?.hitDice ?? {});
			if (updates) void hero.update(updates);
		}
	});
}
