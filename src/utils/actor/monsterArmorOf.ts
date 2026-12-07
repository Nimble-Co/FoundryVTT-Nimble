import {
	MONSTER_ARMOR_TYPES,
	type MonsterArmorType,
} from '../../models/activeEffect/nimbleEffectChoices.js';

/** A monster stores its armor as a text; a hero's armor is an object. An unknown text is no armor. */
export function monsterArmorOf(armor: unknown): MonsterArmorType | null {
	if (typeof armor !== 'string') return null;
	return MONSTER_ARMOR_TYPES.includes(armor as MonsterArmorType)
		? (armor as MonsterArmorType)
		: 'none';
}
