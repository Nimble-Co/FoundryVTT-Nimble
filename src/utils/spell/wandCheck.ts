import type { SpellCostActorLike, SpellLike } from '#types/spellCost.d.ts';
import { hasWeaponProficiency } from '#utils/damage/attackUtils.js';
import { grantSettingsOf } from './grantSettings.js';
import { baseCastTier } from './spellCost.js';

const WAND_CHECK_BASE_DC = 10;
const WANDS = { system: { weaponType: 'Wands' } };

export interface WandCheck {
	dc: number;
}

/**
 * The DC 10 + tier Arcana check a cast of this Granted Spell asks first, or null. Only a grant with
 * the wand check asks it, and only of a hero without the Wands weapon proficiency.
 */
export function wandCheckOf(actor: SpellCostActorLike, spell: SpellLike): WandCheck | null {
	if (!grantSettingsOf(actor, spell).wandCheck) return null;
	if (hasWeaponProficiency(actor, WANDS)) return null;
	return { dc: WAND_CHECK_BASE_DC + baseCastTier(actor, spell) };
}
