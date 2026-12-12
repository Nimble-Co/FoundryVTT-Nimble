/** A rule class as a test builds it: the Foundry DataModel mock takes any source. */
type RuleClass<R> = new (source: any, options: any) => R;

/** What a test puts in place of a rule's predicate: size 0 always passes. */
export interface PredicateStub {
	size: number;
	test?: (domain: Set<string>) => boolean;
}

export interface RuleItemStub {
	isEmbedded: boolean;
	actor: unknown;
	name: string;
	uuid: string;
	id: string;
	img: string;
	getDomain: () => unknown;
}

export function createRuleItemStub(
	actor: unknown,
	{ isEmbedded = true, uuid = 'test-item-uuid' }: { isEmbedded?: boolean; uuid?: string } = {},
): RuleItemStub {
	return {
		isEmbedded,
		actor,
		name: 'Test Item',
		uuid,
		id: 'test-item',
		img: '',
		getDomain: () => [],
	};
}

function ruleSource(type: string, fields: Record<string, unknown>, label: string) {
	return {
		disabled: false,
		label,
		id: 'test-rule-id',
		identifier: '',
		priority: 1,
		predicate: {},
		type,
		...fields,
	};
}

export interface ItemRuleOptions {
	isEmbedded?: boolean;
	uuid?: string;
	label?: string;
	predicate?: PredicateStub;
}

/**
 * A rule on a test item held by `actor`. The DataModel mock does not assign the source, so
 * `fields` (and `disabled: false`) are also set on the instance.
 */
export function createItemRule<R extends object>(
	Rule: RuleClass<R>,
	type: string,
	fields: Record<string, unknown>,
	actor: unknown,
	options: ItemRuleOptions = {},
): R {
	const item = createRuleItemStub(actor, options);
	const rule = new Rule(ruleSource(type, fields, options.label ?? 'Test Rule'), {
		parent: item,
		strict: false,
	});
	Object.assign(rule, { disabled: false, ...fields });
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => options.predicate ?? { size: 0 },
		configurable: true,
	});
	return rule;
}

/**
 * A rule with no parent document. `fields` are set on the instance, and `predicate` too when
 * given.
 */
export function createUnownedRule<R extends object>(
	Rule: RuleClass<R>,
	type: string,
	fields: Record<string, unknown>,
	{ label = '', predicate }: { label?: string; predicate?: object } = {},
): R {
	const rule = new Rule(ruleSource(type, fields, label), { parent: undefined, strict: false });
	Object.assign(rule, fields);
	if (predicate) Object.assign(rule, { predicate });
	return rule;
}
