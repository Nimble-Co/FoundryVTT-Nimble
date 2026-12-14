/** The object types that a hero equips (weapon, armor, shield). The equip toggle switches their rules. */
export const EQUIPPABLE_OBJECT_TYPES: ReadonlySet<string> = new Set(['weapon', 'armor', 'shield']);

/** An object that is not equipped (not a weapon, armor or shield): it works while the hero holds it, also stowed. */
export function isNonEquippableObject(item: { type: string; system?: unknown }): boolean {
	const objectType = (item.system as { objectType?: string } | undefined)?.objectType ?? '';
	return item.type === 'object' && !EQUIPPABLE_OBJECT_TYPES.has(objectType);
}
