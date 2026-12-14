import { collectKnownSchools, type RulesArray } from '#view/dialogs/spellGrantUtils.js';

interface SchoolHolder {
	items?: Iterable<{ type?: string | null; system?: { rules?: unknown } | null }>;
}

/** The spell schools that the Grant Spells rules of the creature's features give it. */
export function knownSpellSchools(actor: SchoolHolder | null | undefined): Set<string> {
	const schools = new Set<string>();
	for (const item of actor?.items ?? []) {
		const rules = item.system?.rules;
		if (item.type === 'feature' && Array.isArray(rules)) {
			collectKnownSchools(rules as RulesArray, schools);
		}
	}
	return schools;
}
