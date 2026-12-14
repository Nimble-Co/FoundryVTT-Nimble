import type { SpellCostActorLike, SpellLike } from '#types/spellCost.d.ts';
import { grantSettingsOf } from './grantSettings.js';
import { baseCastTier } from './spellCost.js';

const WAND_CHECK_BASE_DC = 10;
const WANDS_PROFICIENCY = 'wands';

export interface WandCheck {
	dc: number;
	tier: number;
}

type WandUser = SpellCostActorLike & {
	system?: { proficiencies?: { weapons?: Iterable<string> } } | null;
};

function hasWandsProficiency(actor: WandUser): boolean {
	const weapons = actor?.system?.proficiencies?.weapons ?? [];
	return [...weapons].some((weapon) => weapon.trim().toLowerCase() === WANDS_PROFICIENCY);
}

/**
 * The DC 10 + tier Arcana check a cast of this Granted Spell asks first, or null. Only a grant with
 * the wand check asks it, and only of a hero without the Wands weapon proficiency.
 */
export function wandCheckOf(actor: WandUser, spell: SpellLike): WandCheck | null {
	if (!grantSettingsOf(actor, spell).wandCheck) return null;
	if (hasWandsProficiency(actor)) return null;
	const tier = baseCastTier(actor, spell);
	return { dc: WAND_CHECK_BASE_DC + tier, tier };
}
