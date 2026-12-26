import { describe, expect, it } from 'vitest';

type ItemTypes = readonly string[] | null;

interface RuleClassLike {
	defineSchema: () => Record<string, { initial?: unknown }>;
	itemTypesFor: (data: Record<string, unknown>) => ItemTypes;
}

const USABLE = ['feature', 'monsterFeature', 'object', 'spell'];

/**
 * Each rule type that works only on some item types, with the rule data that makes it so.
 * Every rule type that is not here must work on every item type.
 */
const RESTRICTED: Record<string, { data?: Record<string, unknown>; types: ItemTypes }[]> = {
	actionDelta: [{ types: USABLE }],
	attackOutcome: [
		{ data: { thisItemOnly: true, side: 'yourAttacks' }, types: USABLE },
		{ data: { thisItemOnly: true, side: 'attacksAgainstYou' }, types: null },
		{ data: { thisItemOnly: false }, types: null },
	],
	chargeConsumer: [
		{ data: { cardOffer: null }, types: USABLE },
		{ data: { cardOffer: 'hit' }, types: null },
	],
	critBack: [{ types: USABLE }],
	damageMultiplier: [{ types: USABLE }],
	dieResultEffect: [
		{ data: { itemIdentifier: '' }, types: USABLE },
		{ data: { itemIdentifier: 'longsword' }, types: null },
	],
	freeAssess: [{ types: USABLE }],
	freeMove: [
		{ data: { trigger: 'onActivation' }, types: USABLE },
		{ data: { trigger: 'onTurnStart' }, types: null },
	],
	grantActivation: [
		{ data: { trigger: 'onActivation' }, types: USABLE },
		{ data: { trigger: 'afterMove' }, types: USABLE },
		{ data: { trigger: 'onInterpose' }, types: null },
	],
	grantSpells: [
		{ data: { mode: 'auto' }, types: null },
		{ data: { mode: 'selectSchool' }, types: ['feature', 'background', 'class', 'subclass'] },
		{ data: { mode: 'selectSpell' }, types: ['feature', 'background', 'class', 'subclass'] },
	],
	halfDamageOnKill: [{ types: USABLE }],
	hitCondition: [{ types: USABLE }],
	holdOnTarget: [{ types: USABLE }],
	markTarget: [{ types: USABLE }],
	replaceFeature: [{ types: ['feature'] }],
	resourceCost: [{ types: USABLE }],
	tableRoll: [
		{ data: { when: 'onUse' }, types: USABLE },
		{ data: { when: 'lessManaOrCrit' }, types: null },
	],
};

const ruleClasses = CONFIG.NIMBLE.ruleDataModels as unknown as Record<string, RuleClassLike>;

function initialData(RuleClass: RuleClassLike): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(RuleClass.defineSchema()).map(([name, field]) => [
			name,
			typeof field.initial === 'function' ? field.initial() : field.initial,
		]),
	);
}

function itemTypesOf(type: string, data: Record<string, unknown> = {}): ItemTypes {
	const RuleClass = ruleClasses[type];
	return RuleClass.itemTypesFor({ ...initialData(RuleClass), ...data });
}

const restrictedCases = Object.entries(RESTRICTED).flatMap(([type, cases]) =>
	cases.map(({ data, types }) => [type, JSON.stringify(data ?? {}), data, types] as const),
);

const unrestricted = Object.keys(ruleClasses).filter((type) => !(type in RESTRICTED));

describe('the item types where each rule type works', () => {
	it('lists only registered rule types', () => {
		expect(Object.keys(RESTRICTED).filter((type) => !(type in ruleClasses))).toEqual([]);
	});

	it.each(restrictedCases)('%s with %s', (type, _label, data, types) => {
		expect(itemTypesOf(type, data)).toEqual(types);
	});

	it.each(unrestricted)('%s works on every item type', (type) => {
		expect(itemTypesOf(type)).toBeNull();
	});
});
