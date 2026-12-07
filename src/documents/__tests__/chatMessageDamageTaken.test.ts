import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';

/** Damage that a card deals in other ways than Apply Damage is damage that the creature takes. */

const fireEventMock = vi.fn();
let NimbleChatMessage: typeof import('../chatMessage.js').NimbleChatMessage;

beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../../utils/lastsUntil/lastsUntilEvents.js', async (importOriginal) => ({
		...(await importOriginal<typeof import('../../utils/lastsUntil/lastsUntilEvents.js')>()),
		fireEvent: fireEventMock,
	}));
	({ NimbleChatMessage } = await import('../chatMessage.js'));
});

type Globals = {
	fromUuidSync: ReturnType<typeof vi.fn>;
	game: { user: { isGM: boolean }; actors?: unknown };
	Hooks: { call: ReturnType<typeof vi.fn>; callAll: ReturnType<typeof vi.fn> };
	foundry: { applications: { api: { DialogV2: { wait?: ReturnType<typeof vi.fn> } } } };
};
const globals = () => globalThis as unknown as Globals;

function creature(name: string, hp = 30) {
	const actor = {
		name,
		uuid: `Actor.${name}`,
		system: {
			attributes: {
				armor: 'none',
				hp: { value: hp, temp: 0, max: Math.max(hp, 10) },
				damageResistances: [] as string[],
				damageImmunities: [],
				damageVulnerabilities: [],
			},
			damageReductions: [],
		},
		effects: [],
		getFlag: () => undefined,
		update: vi.fn().mockResolvedValue(undefined),
		deleteEmbeddedDocuments: vi.fn().mockResolvedValue(undefined),
		applyDamage: vi.fn(async (amount: number) => {
			actor.system.attributes.hp.value = Math.max(0, actor.system.attributes.hp.value - amount);
		}),
	};
	return actor;
}

function damageNode(id: string, damageType: string, total: number) {
	return {
		id,
		type: 'damage',
		damageType,
		formula: String(total),
		canCrit: false,
		canMiss: false,
		parentNode: null,
		parentContext: null,
		roll: {
			class: 'Roll',
			formula: String(total),
			total,
			evaluated: true,
			options: {},
			terms: [{ class: 'NumericTerm', number: total, evaluated: true, options: {} }],
		},
		on: {
			hit: [
				{
					id: `${id}-hit`,
					type: 'damageOutcome',
					outcome: 'fullDamage',
					parentNode: id,
					parentContext: 'hit',
				},
			],
		},
	};
}

const takeDamageCalls = () => fireEventMock.mock.calls.filter(([event]) => event === 'takeDamage');

beforeEach(() => {
	vi.clearAllMocks();
	globals().fromUuidSync = vi.fn();
	globals().game.user.isGM = true;
	globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
});

describe('latched miss damage', () => {
	function missedCard() {
		const card = new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: true,
				activation: {
					effects: [damageNode('slash', 'slashing', 7), damageNode('glow', 'radiant', 5)],
				},
			},
		} as unknown as ChatMessage.CreateData);
		card.setFlag = vi.fn().mockResolvedValue(card);
		return card;
	}

	it('is damage that the held creature takes, once, with the types that got through', async () => {
		const held = creature('Held');
		held.system.attributes.damageResistances = [];
		globals().fromUuidSync.mockReturnValue(held);
		const card = missedCard();

		await card.applyLatchedMissDamage('Actor.Held');

		expect(takeDamageCalls()).toEqual([
			['takeDamage', held, { damageTypes: ['slashing', 'radiant'] }, card],
		]);
	});
});

describe('half damage on a kill', () => {
	let quarry: ReturnType<typeof creature>;
	let nearby: ReturnType<typeof creature>;

	beforeEach(() => {
		globals().foundry.applications.api.DialogV2.wait = vi.fn().mockResolvedValue('token:near');
		quarry = creature('Quarry', 9);
		nearby = creature('Nearby', 20);
		const parent = { grid: { isGridless: true, size: 100 }, tokens: [] as object[] };
		const token = (id: string, x: number, actor: object) => ({
			id,
			name: id,
			x,
			y: 0,
			width: 1,
			height: 1,
			actor,
			parent,
		});
		const killed = token('dead', 0, quarry);
		const hunterToken = token('hunter', -100, creature('Hunter'));
		parent.tokens = [hunterToken, killed, token('near', 200, nearby)];
		globals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === 'Scene.s.Token.dead' ? killed : null,
		);
		const item = {
			rules: new Map([
				['splash', { type: 'halfDamageOnKill', disabled: false, halfOnKill: () => 4 }],
			]),
		};
		const hunter = {
			uuid: 'Actor.hunter',
			items: { get: (id: string) => (id === 'throat' ? item : null) },
			getActiveTokens: () => [hunterToken],
		};
		globals().game.actors = Object.assign([], {
			get: (id: string) => (id === 'hunter' ? hunter : null),
		});
	});

	afterEach(() => {
		delete globals().foundry.applications.api.DialogV2.wait;
		delete globals().game.actors;
	});

	it('is damage that the other creature takes, once, with the types of the kill', async () => {
		const card = new NimbleChatMessage({
			id: 'msg-kill',
			type: 'spell',
			speaker: { actor: 'hunter' },
			flags: { [SYSTEM_ID]: { itemId: 'throat' } },
			system: {
				targets: ['Scene.s.Token.dead'],
				isCritical: false,
				isMiss: false,
				activation: { effects: [damageNode('bite', 'piercing', 9)] },
			},
		} as unknown as ChatMessage.CreateData);
		Object.assign(card, { update: vi.fn().mockResolvedValue(card) });

		await card.applyAllDamage();

		expect(nearby.applyDamage).toHaveBeenCalledWith(4);
		expect(takeDamageCalls().filter(([, actor]) => actor === nearby)).toEqual([
			['takeDamage', nearby, { damageTypes: ['piercing'] }, card],
		]);
	});
});
