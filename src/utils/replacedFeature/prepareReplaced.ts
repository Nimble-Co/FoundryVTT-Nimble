import { itemIdentifier } from '../documents/identifierFromName.js';

/** An item as the replace step reads it. Data preparation sets `replacedBy`. */
export interface ReplaceableItem {
	type: string;
	name: string;
	system: { identifier?: string | null; rules?: unknown };
	unusable?: string | null;
	/** the name of the feature that replaces this one now; null when none does */
	replacedBy?: string | null;
}

interface ReplaceRuleSource {
	type?: unknown;
	feature?: unknown;
	disabled?: unknown;
}

function replacedIdentifiers(item: ReplaceableItem): string[] {
	const rules = Array.isArray(item.system?.rules) ? (item.system.rules as ReplaceRuleSource[]) : [];
	return rules
		.filter((rule) => rule?.type === 'replaceFeature' && rule.disabled !== true)
		.map((rule) => String(rule.feature ?? '').trim())
		.filter(Boolean);
}

/**
 * The data preparation step after Unusable: each feature that a usable feature's Replace Feature rule
 * names gets the name of that feature in `replacedBy`. Every other item gets null.
 */
export function prepareReplaced(items: Iterable<ReplaceableItem>): void {
	const all = [...items];
	const features = all.filter((item) => item.type === 'feature');
	const replacers = new Map<string, ReplaceableItem>();
	for (const item of features) {
		if (item.unusable) continue;
		for (const identifier of replacedIdentifiers(item)) {
			if (!replacers.has(identifier)) replacers.set(identifier, item);
		}
	}
	for (const item of all) {
		const replacer =
			item.type === 'feature'
				? replacers.get(itemIdentifier(item.system?.identifier, item.name ?? ''))
				: undefined;
		item.replacedBy = replacer && replacer !== item ? replacer.name : null;
	}
}
