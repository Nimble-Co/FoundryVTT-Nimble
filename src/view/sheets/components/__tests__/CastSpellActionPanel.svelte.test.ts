import { render, screen } from '@testing-library/svelte';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { NimbleCharacter } from '../../../../documents/actor/character.js';
import { createSpellPanelState } from '../CastSpellActionPanel.svelte.js';
import CastSpellActionPanelTestHarness from './CastSpellActionPanel.testHarness.svelte';

function createSpellFixture(cost: { type: string; quantity?: number; isReaction?: boolean }): Item {
	return {
		system: {
			activation: { cost },
		},
	} as unknown as Item;
}

function createPanelState() {
	return createSpellPanelState(
		() => ({ reactive: { items: [] } }) as unknown as NimbleCharacter,
		() => async () => {},
	);
}

describe('createSpellPanelState', () => {
	describe('getSpellMetadata', () => {
		it('shows the localized Free label for an explicit zero action cost', () => {
			const state = createPanelState();

			expect(state.getSpellMetadata(createSpellFixture({ type: 'action', quantity: 0 }))).toBe(
				'Free',
			);
		});

		it('defaults a missing action cost quantity to a single action', () => {
			const state = createPanelState();

			expect(state.getSpellMetadata(createSpellFixture({ type: 'action' }))).toBe('1 Action');
		});

		it('pluralizes multi-action costs', () => {
			const state = createPanelState();

			expect(state.getSpellMetadata(createSpellFixture({ type: 'action', quantity: 2 }))).toBe(
				'2 Actions',
			);
		});

		it('names a reaction instead of counting its actions', () => {
			const state = createPanelState();

			expect(
				state.getSpellMetadata(
					createSpellFixture({ type: 'action', quantity: 1, isReaction: true }),
				),
			).toBe('Reaction');
			expect(
				state.getSpellMetadata(
					createSpellFixture({ type: 'action', quantity: 2, isReaction: true }),
				),
			).toBe('Reaction (2 Actions)');
		});

		it('labels the legacy reaction cost type instead of rendering undefined', () => {
			const state = createPanelState();

			expect(state.getSpellMetadata(createSpellFixture({ type: 'reaction', quantity: 1 }))).toBe(
				'Reaction',
			);
		});
	});

	describe('getSpellCostLabel', () => {
		function createListedSpell(tier: number, scalingMode = 'none') {
			return {
				type: 'spell',
				name: `Tier ${tier} Spell`,
				system: { tier, scaling: { mode: scalingMode } },
			};
		}

		function createPanelStateListing(spells: object[], actor: Record<string, unknown> = {}) {
			return createSpellPanelState(
				() => ({ reactive: { items: spells }, ...actor }) as unknown as NimbleCharacter,
				() => async () => {},
			);
		}

		it('costs a tiered spell its tier in mana when no class declares another cost', () => {
			const state = createPanelStateListing([createListedSpell(3)]);

			expect(state.getSpellCostLabel(state.spells[0] as unknown as Item)).toBe('3 Mana');
		});

		it('shows no mana for a Granted Spell whose grant pays the mana', () => {
			const granted = {
				...createListedSpell(3),
				flags: { nimble: { grantedSpell: { item: 'wand', rule: 'grant' } } },
			};
			const wand = {
				id: 'wand',
				type: 'object',
				rules: new Map([['grant', { type: 'grantSpells', castTier: null, mana: 'none' }]]),
			};
			const state = createPanelStateListing([granted], {
				items: { contents: [wand] },
				system: { resources: { highestUnlockedSpellTier: 3 } },
			});

			expect(state.getSpellCostLabel(state.spells[0] as unknown as Item)).toBeNull();
		});

		it("shows the feature's cost, not the class pool, on a Granted Spell whose feature cost is its only cost", () => {
			const granted = {
				...createListedSpell(9),
				flags: { nimble: { grantedSpell: { item: 'enveloped', rule: 'grant', stays: true } } },
			};
			const poolClass = {
				type: 'class',
				flags: {},
				system: { spellcasting: { cost: { poolIdentifier: 'pilfered-power', amount: '1' } } },
			};
			const enveloped = {
				id: 'enveloped',
				type: 'feature',
				rules: new Map([
					[
						'grant',
						{ type: 'grantSpells', castTier: null, mana: 'normal', unlockedTier: 'ignore' },
					],
				]),
			};
			const wounds = {
				type: 'useOption',
				key: 'enveloped.option',
				appliesTo: () => true,
				appliesToSpell: () => true,
				parentDocument: { id: 'enveloped', name: 'Enveloped', uuid: 'Actor.a.Item.enveloped' },
				resourceCost: { kind: 'wounds', amount: '1d4', source: 'Enveloped' },
				chargePoolIdentifier: '',
				replacesSpellCost: true,
				onlyCostOfGrantedSpells: true,
				pickList: [],
			};
			const state = createPanelStateListing([granted], {
				items: { contents: [poolClass, enveloped] },
				rules: [wounds],
				getRollData: () => ({}),
				system: { resources: { highestUnlockedSpellTier: 5 } },
			});

			expect(state.getSpellCostLabel(state.spells[0] as unknown as Item)).toBe('1d4 Wounds');
		});

		it('shows no cost for a cantrip', () => {
			const state = createPanelStateListing([createListedSpell(0)]);

			expect(state.getSpellCostLabel(state.spells[0] as unknown as Item)).toBeNull();
		});

		it('refuses a spell the panel does not list', () => {
			const state = createPanelStateListing([]);

			expect(() =>
				state.getSpellCostLabel({ name: 'Stray', system: { tier: 1 } } as unknown as Item),
			).toThrow('Stray');
		});

		it('evaluates a pool cost formula once for the whole spell list', () => {
			const poolClass = {
				type: 'class',
				flags: {},
				system: { spellcasting: { cost: { poolIdentifier: 'pilfered-power', amount: '1 + 1' } } },
			};
			const spells = [1, 2, 3].map((tier) => ({
				type: 'spell',
				name: `Spell ${tier}`,
				system: { tier },
			}));
			const getRollData = vi.fn(() => ({}));
			const state = createSpellPanelState(
				() =>
					({
						reactive: { items: spells },
						items: { contents: [poolClass] },
						getRollData,
					}) as unknown as NimbleCharacter,
				() => async () => {},
			);

			const labels = state.spells.map((spell) => state.getSpellCostLabel(spell as unknown as Item));

			expect(labels).toEqual(['2 pilfered-power', '2 pilfered-power', '2 pilfered-power']);
			expect(getRollData).toHaveBeenCalledTimes(1);
		});

		it('shows the cost at the tier a pinning class would actually cast at', () => {
			const pinningClass = { type: 'class', system: { spellcasting: { castAtHighestTier: true } } };
			const state = createPanelStateListing([createListedSpell(1, 'upcast')], {
				items: { contents: [pinningClass] },
				system: { resources: { highestUnlockedSpellTier: 3 } },
			});

			expect(state.getSpellCostLabel(state.spells[0] as unknown as Item)).toBe('3 Mana');
		});

		it('shows the own-tier cost of a spell that does not scale under a pinning class', () => {
			const pinningClass = { type: 'class', system: { spellcasting: { castAtHighestTier: true } } };
			const state = createPanelStateListing([createListedSpell(1)], {
				items: { contents: [pinningClass] },
				system: { resources: { highestUnlockedSpellTier: 5 } },
			});

			expect(state.getSpellCostLabel(state.spells[0] as unknown as Item)).toBe('1 Mana');
		});
	});
});

function createSpellItem(options: {
	id: string;
	name: string;
	chargePool?: { identifier: string; current: number; max: number };
}) {
	const pool = options.chargePool;
	const item = {
		_id: options.id,
		id: options.id,
		name: options.name,
		type: 'spell',
		sort: 0,
		rules: new Map(
			pool
				? [
						[
							'0',
							{
								type: 'chargePool',
								identifier: pool.identifier,
								max: String(pool.max),
								initial: 'max',
							},
						],
					]
				: [],
		),
		flags: {
			nimble: {
				chargePools: pool ? { [pool.identifier]: { current: pool.current, max: pool.max } } : {},
			},
		},
		system: {
			tier: 1,
			properties: { selected: [] },
			activation: { cost: { type: 'action', quantity: 1 } },
			description: {},
		},
	} as Record<string, unknown>;

	item.reactive = item;

	return item;
}

function createSpellActor(items: ReturnType<typeof createSpellItem>[]) {
	// The panel reads `items` as a list while the charge helpers read it as an
	// embedded collection, so the fixture answers to both shapes.
	const itemCollection = Object.assign(items, {
		contents: items,
		get: (id: string) => items.find((item) => item.id === id),
	});

	const actor = {
		id: 'spell-panel-actor',
		type: 'character',
		flags: { nimble: { chargePools: {} } },
		items: itemCollection,
		getRollData: () => ({}),
	} as Record<string, unknown>;

	actor.reactive = actor;

	return actor;
}

describe('CastSpellActionPanel charge indicators', () => {
	beforeAll(() => {
		// The badge tooltip escapes every interpolated value; the shared Foundry
		// mock has no escapeHTML, so stand one in for this suite only.
		(foundry.utils as unknown as { escapeHTML: (value: string) => string }).escapeHTML = (
			value: string,
		) => value;
	});

	it('shows the remaining charges on a spell that has a pool', () => {
		const actor = createSpellActor([
			createSpellItem({
				id: 'spell-1',
				name: 'Firebolt',
				chargePool: { identifier: 'firebolt-uses', current: 1, max: 2 },
			}),
		]);

		render(CastSpellActionPanelTestHarness, { actor, application: { _onDragStart: vi.fn() } });

		expect(screen.getByText('1/2')).toBeInTheDocument();
	});

	it('leaves a spell without pools untouched', () => {
		const actor = createSpellActor([createSpellItem({ id: 'spell-1', name: 'Firebolt' })]);

		const { container } = render(CastSpellActionPanelTestHarness, {
			actor,
			application: { _onDragStart: vi.fn() },
		});

		expect(container.querySelector('.charge-indicator')).not.toBeInTheDocument();
	});
});
