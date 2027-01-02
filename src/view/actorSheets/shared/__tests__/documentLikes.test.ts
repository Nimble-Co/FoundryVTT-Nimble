import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { UNUSABLE_REASON } from '#utils/actorTransformation/unusableReason.js';
import { SUMMON_LIFETIME_FLAG } from '#utils/summons/summonLifetime.js';
import { setUserIsGm, unidentifiedRing } from '../../../../../tests/fixtures/unidentifiedObject.ts';
import { effectLike, itemLike } from '../documentLikes.ts';

function itemWith(rules: Record<string, unknown>[]) {
	return {
		id: 'boots',
		uuid: 'Item.boots',
		name: 'Boots',
		img: '',
		type: 'object',
		system: {},
		rules: new Map(rules.map((rule) => [String(rule.id), rule])),
	} as unknown as Item;
}

describe('itemLike', () => {
	it('gives the amount the rule applied, and works out none of its own', () => {
		const item = itemWith([
			{
				id: 'applied',
				type: 'speedBonus',
				appliedAmount: 3,
				appliesTo: () => true,
				toObject: () => ({ value: '@level' }),
			},
			{ id: 'none', type: 'speedBonus', appliesTo: () => false, toObject: () => ({ value: '2' }) },
		]);

		const [applied, none] = itemLike(item).rules;

		expect(applied).toMatchObject({ id: 'applied', active: true, amount: 3 });
		expect(none).toMatchObject({ id: 'none', active: false, amount: undefined });
	});

	it('marks an item that its actor cannot use now', () => {
		const dagger = { ...itemWith([]), system: { objectType: 'weapon' } } as unknown as Item;
		const inActorTransform = { ...dagger, unusable: UNUSABLE_REASON };
		const inNoActorTransform = { ...dagger, unusable: null };

		expect(itemLike(inActorTransform as unknown as Item).unusable).toBe(true);
		expect(itemLike(inNoActorTransform as unknown as Item).unusable).toBe(false);
	});

	it('names the Form that an item is a part of', () => {
		const talons = { ...itemWith([]), flags: { nimble: { form: 'wolf' } } } as unknown as Item;

		expect(itemLike(talons).formId).toBe('wolf');
		expect(itemLike(itemWith([])).formId).toBeUndefined();
	});

	it('gives a player the unidentified name of an unidentified object', () => {
		setUserIsGm(false);

		expect(itemLike(unidentifiedRing() as unknown as Item).name).toBe('Plain Ring');
	});
});

describe('itemLike of a Granted Spell', () => {
	function hero(rules: object[]) {
		const pact = {
			id: 'pact',
			type: 'feature',
			rules: new Map([['grant', { type: 'grantSpells', castTier: null, mana: 'normal' }]]),
		};
		return {
			items: { contents: [pact] },
			rules,
			getRollData: () => ({}),
			system: { resources: { highestUnlockedSpellTier: 3 } },
		};
	}

	function grantedSpell(actor: object) {
		return {
			...itemWith([]),
			type: 'spell',
			parent: actor,
			system: { tier: 2 },
			flags: { nimble: { grantedSpell: { item: 'pact', rule: 'grant', stays: true } } },
		} as unknown as Item;
	}

	const onlyCost = {
		type: 'useOption',
		key: 'pact.option',
		appliesTo: () => true,
		appliesToSpell: () => true,
		parentDocument: { id: 'pact', name: 'Pact', uuid: 'Actor.a.Item.pact' },
		resourceCost: { kind: 'hp', amount: 9, source: 'Pact' },
		chargePoolIdentifier: '',
		replacesSpellCost: true,
		onlyCostOfGrantedSpells: true,
		pickList: [],
	};

	it('casts for no mana when an option of its source item is its only cost', () => {
		expect(itemLike(grantedSpell(hero([onlyCost]))).castMana).toBe(0);
	});

	it('casts for its tier in mana with no such option', () => {
		expect(itemLike(grantedSpell(hero([]))).castMana).toBe(2);
	});
});

describe('effectLike', () => {
	beforeEach(() => {
		vi.stubGlobal('fromUuidSync', () => null);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const effectOn = (parent: { documentName: string; id: string }, origin: string | null) =>
		({
			id: 'shield',
			name: 'Shield',
			img: '',
			statuses: new Set(),
			origin,
			parent,
			duration: {},
			getFlag: () => undefined,
			system: {},
			_source: {},
		}) as never;

	it('makes an effect on the actor temporary, also when its origin is an item of that actor', () => {
		const applied = effectLike(
			effectOn({ documentName: 'Actor', id: 'hero' }, 'Actor.hero.Item.frost'),
		);

		expect(applied.temporary).toBe(true);
		expect(applied.itemId).toBeNull();
	});

	it('gives the stacks of an effect with Stacks on, and none for one with Stacks off', () => {
		const stacked = (on: boolean) =>
			Object.assign(effectOn({ documentName: 'Actor', id: 'hero' }, null), {
				system: { stacks: { on, count: 3 } },
			});

		expect(effectLike(stacked(true)).stacks).toBe(3);
		expect(effectLike(stacked(false)).stacks).toBeUndefined();
	});

	it('keeps an effect on an item, with no duration, passive', () => {
		const kept = effectLike(effectOn({ documentName: 'Item', id: 'frost' }, null));

		expect(kept.temporary).toBe(false);
		expect(kept.itemId).toBe('frost');
	});

	it('marks the effect that keeps a summon alive as bookkeeping', () => {
		const lifetime = Object.assign(effectOn({ documentName: 'Actor', id: 'hero' }, null), {
			flags: { [SYSTEM_ID]: { [SUMMON_LIFETIME_FLAG]: 'cast-1' } },
		});

		expect(effectLike(lifetime).bookkeeping).toBe(true);
		expect(effectLike(effectOn({ documentName: 'Actor', id: 'hero' }, null)).bookkeeping).toBe(
			false,
		);
	});
});
