import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import lang from '../../../../../public/lang/en.json';
import { stubSchemaFieldRenderGlobals } from '../../../../../tests/fixtures/schemaFieldRender.js';
import RuleCard from '../RuleCard.svelte';

stubSchemaFieldRenderGlobals();

const manager = { updateRule: vi.fn().mockResolvedValue(undefined) };
const ruleDataModels = CONFIG.NIMBLE.ruleDataModels as Record<string, unknown>;
const itemTypeLabels = lang.TYPES.Item as Record<string, string>;

const modeRule = {
	itemTypesFor: (data: Record<string, unknown>) =>
		data.mode === 'pick' ? ['feature', 'background'] : null,
	defineSchema: () => ({}),
};

const itemOf = (type: string) => ({ documentName: 'Item', type });

function warningOf(rule: Record<string, unknown>, document: unknown) {
	const { container } = render(RuleCard, {
		rule,
		manager,
		document: document as never,
	});
	return container.querySelector('.nimble-rule-card__warning')?.textContent?.trim() ?? null;
}

beforeEach(() => {
	const localize = game.i18n.localize.bind(game.i18n);
	vi.spyOn(game.i18n, 'localize').mockImplementation((key: string) => {
		const type = key.match(/^TYPES\.Item\.(\w+)$/)?.[1];
		return type ? (itemTypeLabels[type] ?? key) : localize(key);
	});
	ruleDataModels.testModeRule = modeRule;
});

afterEach(() => {
	vi.restoreAllMocks();
	delete ruleDataModels.testModeRule;
});

describe('the item type warning on a rule card', () => {
	it('a Grant Spells rule on an object names the item types where it works', () => {
		const warning = warningOf({ id: 'r1', type: 'grantSpells', mode: 'auto' }, itemOf('object'));

		expect(warning).toBe(
			'This rule does nothing on this item type (Object). It works only on these item types: Feature, Background, Class, Subclass.',
		);
	});

	it.each(['feature', 'background', 'class', 'subclass'])(
		'a Grant Spells rule on a %s has no warning',
		(type) => {
			expect(warningOf({ id: 'r1', type: 'grantSpells', mode: 'auto' }, itemOf(type))).toBeNull();
		},
	);

	it.each(['selectSchool', 'selectSpell'])(
		'a Grant Spells rule in %s mode on a class or subclass has no warning, as its tiers unlock spell tiers',
		(mode) => {
			expect(warningOf({ id: 'r1', type: 'grantSpells', mode }, itemOf('class'))).toBeNull();
			expect(warningOf({ id: 'r1', type: 'grantSpells', mode }, itemOf('subclass'))).toBeNull();
			expect(warningOf({ id: 'r1', type: 'grantSpells', mode }, itemOf('object'))).toBe(
				'This rule does nothing on this item type (Object). It works only on these item types: Feature, Background, Class, Subclass.',
			);
		},
	);

	it('a Spend or Sacrifice rule on a boon names the item types that can be used', () => {
		expect(warningOf({ id: 'r1', type: 'resourceCost' }, itemOf('boon'))).toBe(
			'This rule does nothing on this item type (Boon). It works only on these item types: Feature, Monster Feature, Object, Spell.',
		);
	});

	it.each(['boon', 'class', 'background', 'ancestry'])(
		'a Spell or Attack Option on a %s item has no warning, as the roll window reads it from the whole actor',
		(type) => {
			expect(warningOf({ id: 'r1', type: 'useOption' }, itemOf(type))).toBeNull();
		},
	);

	it('a Charge Consumer on a boon warns, but not when it is offered on a card', () => {
		const rule = { id: 'r1', type: 'chargeConsumer' };

		expect(warningOf({ ...rule, cardOffer: null }, itemOf('boon'))).toMatch(/\(Boon\)/);
		expect(warningOf({ ...rule, cardOffer: 'hit' }, itemOf('boon'))).toBeNull();
	});

	it('a rule type with no declaration works on every item type', () => {
		expect(warningOf({ id: 'r1', type: 'note' }, itemOf('object'))).toBeNull();
	});

	it('a rule type can make its item types depend on its data', () => {
		const rule = { id: 'r1', type: 'testModeRule' };

		expect(warningOf({ ...rule, mode: 'auto' }, itemOf('object'))).toBeNull();
		expect(warningOf({ ...rule, mode: 'pick' }, itemOf('object'))).toBe(
			'This rule does nothing on this item type (Object). It works only on these item types: Feature, Background.',
		);
	});

	it('a rule on an Active Effect gets no item type warning', () => {
		expect(
			warningOf(
				{ id: 'r1', type: 'grantSpells', mode: 'auto' },
				{ documentName: 'ActiveEffect', type: 'nimble' },
			),
		).toBeNull();
	});
});
