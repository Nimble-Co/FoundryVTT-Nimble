import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heroActorStub, stubItemActivation } from '../../../../tests/fixtures/itemActivation.js';
import {
	ItemActivationManager,
	testDependencies,
} from '../../../managers/ItemActivationManager.js';
import { NimbleSpellItem } from '../spell.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const WAND_POOL = 'actor:wand-charges';
const WARD_POOL = 'actor:ward';

/** A Wand of Fly: 1 charge each cast of its spell, and the wand check. */
function wandOfFly() {
	return {
		id: 'wand',
		name: 'Wand of Fly',
		type: 'object',
		flags: {},
		system: { objectType: 'misc' },
		rules: new Map<string, Record<string, unknown>>([
			[
				'charges',
				{
					type: 'chargePool',
					disabled: false,
					id: 'charges',
					identifier: 'wand-charges',
					label: 'Charges',
					scope: 'actor',
					max: '3',
					initial: 'max',
					recoveries: [],
				},
			],
			[
				'cost',
				{
					type: 'chargeConsumer',
					disabled: false,
					id: 'cost',
					poolIdentifier: 'wand-charges',
					poolScope: 'actor',
					cost: '1',
					spentOn: 'grantedSpells',
				},
			],
			[
				'grant',
				{
					type: 'grantSpells',
					disabled: false,
					id: 'grant',
					mana: 'none',
					unlockedTier: 'ignore',
					castTier: null,
					castActions: null,
					wandCheck: true,
				},
			],
		]),
	};
}

/** A homebrew pool that gains 1 charge on a hit, with no condition. */
function ward() {
	return {
		id: 'ward-item',
		name: 'Ward',
		type: 'feature',
		flags: {},
		system: {},
		rules: new Map([
			[
				'pool',
				{
					type: 'chargePool',
					disabled: false,
					id: 'pool',
					identifier: 'ward',
					label: 'Ward',
					scope: 'actor',
					max: '2',
					initial: 'max',
					recoveries: [{ trigger: 'onHit', mode: 'add', value: '1' }],
				},
			],
		]),
	};
}

function hero() {
	const items = [wandOfFly(), ward()];
	const actor = heroActorStub({
		id: 'berserker',
		flags: {
			nimble: {
				chargePools: {
					[WAND_POOL]: { identifier: 'wand-charges', current: 3, max: 3, seeded: true },
					[WARD_POOL]: { identifier: 'ward', current: 0, max: 2, seeded: true },
				},
			},
		},
		items,
		mana: 0,
	});
	return Object.assign(actor, {
		items: { contents: items, get: (id: string) => items.find((item) => item.id === id) },
		system: { ...actor.system, proficiencies: { weapons: [] } },
		rollSkillCheck: vi.fn(async () => ({ roll: { total: 2, terms: [] }, rollData: {} })),
	});
}

type Hero = ReturnType<typeof hero>;

const charges = (actor: Hero, pool: string) => actor.flags.nimble.chargePools[pool].current;

/** The Fly row that the wand grants. */
function fly(actor: Hero) {
	return Object.assign(Object.create(NimbleSpellItem.prototype), {
		id: 'fly',
		uuid: 'Actor.berserker.Item.fly',
		name: 'Fly',
		img: 'icon.webp',
		permission: 3,
		type: 'spell',
		actor,
		isEmbedded: true,
		tags: new Set<string>(),
		flags: { nimble: { grantedSpell: { item: 'wand', rule: 'grant' } } },
		rules: new Map(),
		system: { tier: 2, school: 'wind', properties: { selected: [] }, activation: { effects: [] } },
		getDomain: () => new Set<string>(),
		prepareChatCardData: vi.fn(async () => ({})),
		_createActivationCard: vi.fn(async () => null),
	});
}

function FakeActivationDialog() {
	return { render: async () => undefined, promise: Promise.resolve({ rollMode: 0 }) };
}

let restoreActivation: () => void;

beforeEach(() => {
	restoreActivation = stubItemActivation(testDependencies, {
		ItemActivationConfigDialog: FakeActivationDialog,
		DamageRoll: class {},
	});
	vi.spyOn(ItemActivationManager.prototype, 'getData').mockResolvedValue({
		activation: { effects: [] },
		rolls: [],
		rollHidden: false,
		incomingReactions: [],
	} as never);
	globals.game.settings = {
		get: (_scope: string, key: string) => key === 'automation.resourceSpending',
	};
	globals.ChatMessage.create = vi.fn(async (data: object) => ({ id: 'check', ...data }));
	globals.ChatMessage.applyMode = vi.fn();
	vi.stubGlobal('fromUuidSync', () => null);
});

afterEach(() => {
	restoreActivation();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('a failed wand check', () => {
	it('spends the charge of the cast, and casts nothing', async () => {
		const actor = hero();
		const spell = fly(actor);

		await spell.activate({ fastForward: true });

		expect(spell._createActivationCard).not.toHaveBeenCalled();
		expect(charges(actor, WAND_POOL)).toBe(2);
	});

	it('names the spell and the outcome on the check card', async () => {
		await fly(hero()).activate({ fastForward: true });

		expect(globals.ChatMessage.create).toHaveBeenCalledWith(
			expect.objectContaining({
				flavor:
					'Fly: DC 12 Arcana check failed. The spell is not cast. Its actions and the charge are spent.',
			}),
		);
	});

	it('gives no recovery on a hit, as it is no attack', async () => {
		const actor = hero();

		await fly(actor).activate({ fastForward: true });

		expect(charges(actor, WARD_POOL)).toBe(0);
	});

	it('spends no charge on a cast that a rule gives free of its uses', async () => {
		const actor = hero();

		await fly(actor).activate({
			fastForward: true,
			free: { of: ['uses'], reason: { key: 'Free' } } as never,
		});

		expect(charges(actor, WAND_POOL)).toBe(3);
	});
});
