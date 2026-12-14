import localize from '#utils/localize.js';

interface ItemTypesDeclaration {
	itemTypesFor?: (data: Record<string, unknown>) => readonly string[] | null;
}

const typeLabel = (type: string) => localize(`TYPES.Item.${type}`);

/** The warning for a rule on an item type where it does not work. Null when it works there, or on an effect. */
export function itemTypeWarning(
	RuleClass: unknown,
	rule: Record<string, unknown>,
	parent: { documentName?: string | null; type?: string } | null | undefined,
): string | null {
	if (parent?.documentName !== 'Item' || !parent.type) return null;
	const types = (RuleClass as ItemTypesDeclaration | undefined)?.itemTypesFor?.(rule) ?? null;
	if (!types || types.includes(parent.type)) return null;
	return localize('NIMBLE.rulesBuilder.wrongItemType', {
		type: typeLabel(parent.type),
		types: types.map(typeLabel).join(', '),
	});
}
