import type { SpellIndex, SpellIndexEntry } from '#utils/spell/getSpells.js';

/** A tier 0 fire spell that is not a utility spell and belongs to no class, unless told. */
export function createSpellEntry(
	overrides: Partial<SpellIndexEntry> & { uuid: string; name: string },
): SpellIndexEntry {
	return {
		img: 'icons/svg/item-bag.svg',
		school: 'fire',
		tier: 0,
		isUtility: false,
		classes: [],
		...overrides,
	};
}

/** The spell index the entries make: by school, then by tier. */
export function createSpellIndex(entries: SpellIndexEntry[]): SpellIndex {
	const index: SpellIndex = new Map();
	for (const entry of entries) {
		if (!index.has(entry.school)) {
			index.set(entry.school, new Map());
		}
		const tierMap = index.get(entry.school)!;
		if (!tierMap.has(entry.tier)) {
			tierMap.set(entry.tier, []);
		}
		tierMap.get(entry.tier)!.push(entry);
	}
	return index;
}
