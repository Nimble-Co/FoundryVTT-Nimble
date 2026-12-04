import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { NimbleChatMessage } from '../chatMessage.js';

/**
 * Charge pool refills for a kill: one attack or spell that kills one or more enemies adds the refill
 * once. An enemy is a creature whose token is Hostile to the attacker's Friendly token, or the
 * other way around.
 */

const { FRIENDLY, NEUTRAL, HOSTILE } = { FRIENDLY: 1, NEUTRAL: 0, HOSTILE: -1 };

type TestGlobals = {
	fromUuidSync: ReturnType<typeof vi.fn>;
	game: {
		user: { id?: string; isGM: boolean };
		users?: { get(id: string): unknown };
		actors?: { get(id: string): unknown };
		scenes?: { get(id: string): unknown };
		settings?: { get: (scope: string, key: string) => unknown };
	};
	Hooks: { call: ReturnType<typeof vi.fn>; callAll: ReturnType<typeof vi.fn> };
	CONST: { TOKEN_DISPOSITIONS: Record<string, number> };
};

const globals = () => globalThis as unknown as TestGlobals;

/** A hero with the Thunderfang pool, which refills from these entries. */
function hero(recoveries: Array<Record<string, unknown>>, current = 0) {
	const flags = {
		nimble: {
			chargePools: {
				'actor:thunder': {
					id: 'actor:thunder',
					identifier: 'thunder',
					scope: 'actor',
					sourceItemId: 'feature-1',
					sourceItemName: 'Beast of the Pack',
					label: 'Thunderfang',
					current,
					max: 99,
					seeded: true,
					recoveries,
				},
			} as Record<string, Record<string, unknown>>,
		},
	};
	const actor = {
		id: 'hero',
		name: 'Hero',
		type: 'character' as const,
		isOwner: true,
		flags,
		items: { contents: [] as unknown[], get: () => undefined },
		getRollData: () => ({}),
		getDomain: () => new Set<string>(),
		getFlag: (scope: string, key: string) =>
			scope === ChargePoolRuleConfig.flagScope && key === ChargePoolRuleConfig.flagKey
				? flags.nimble.chargePools
				: undefined,
		update: vi.fn(async (changes: Record<string, unknown>) => {
			const payload = (foundry.utils.getProperty(changes, ChargePoolRuleConfig.flagPath) ??
				changes[ChargePoolRuleConfig.flagPath]) as Record<string, Record<string, unknown>>;
			Object.assign(flags.nimble.chargePools, payload);
			return actor;
		}),
		system: { attributes: { hp: { value: 20, temp: 0, max: 20 } } },
	};
	actor.items.contents = [
		{
			id: 'feature-1',
			name: 'Beast of the Pack',
			actor,
			rules: new Map([
				[
					'0',
					{
						type: 'chargePool',
						id: 'pool-rule',
						identifier: 'thunder',
						scope: 'actor',
						max: '99',
						initial: 'zero',
						recoveries,
					},
				],
			]),
			flags: { nimble: { chargePools: {} } },
			update: vi.fn(async () => ({})),
		},
	];
	return actor;
}

function creature(name: string, hp = 3) {
	const actor = {
		name,
		type: 'npc',
		applyDamage: vi.fn(async (amount: number) => {
			actor.system.attributes.hp.value = Math.max(0, actor.system.attributes.hp.value - amount);
		}),
		system: {
			attributes: {
				armor: 'none',
				hp: { value: hp, temp: 0, max: hp },
				damageResistances: [],
				damageImmunities: [],
				damageVulnerabilities: [],
			},
			damageReductions: [],
		},
		effects: [],
		update: vi.fn(),
	};
	return actor;
}

const rolled = (total: number) => ({
	class: 'Roll',
	formula: String(total),
	total,
	evaluated: true,
	options: {},
	terms: [{ class: 'NumericTerm', number: total, evaluated: true, options: {} }],
});

/** An attack card of the hero that deals 6 to each target. */
function attack(
	targets: string[],
	{ isCritical = false, given = [] as Array<Record<string, unknown>> } = {},
) {
	const card = new NimbleChatMessage({
		type: 'feature',
		speaker: { scene: 'scene', token: 'hero-token', actor: 'hero' },
		system: {
			targets,
			isCritical,
			isMiss: false,
			activation: {
				effects: [
					{
						id: 'fang',
						type: 'damage',
						damageType: 'piercing',
						formula: '6',
						parentNode: null,
						parentContext: null,
						roll: rolled(6),
						on: {
							hit: [
								{
									id: 'fang-hit',
									type: 'damageOutcome',
									outcome: 'fullDamage',
									parentNode: 'fang',
									parentContext: 'hit',
								},
							],
						},
					},
				],
			},
		},
	} as unknown as ChatMessage.CreateData);
	// The item use writes what its refills gave, only when they gave something.
	const flags: Record<string, Record<string, unknown>> = {
		[SYSTEM_ID]: given.length > 0 ? { chargeRecoveryGiven: given } : {},
	};
	Object.assign(card, {
		id: 'card',
		flags,
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [key, value] of Object.entries(changes)) {
				if (key.startsWith('flags.')) foundry.utils.setProperty(card, key, value);
			}
			return card;
		}),
	});
	return card;
}

const KILL_REFILLS = [
	{ trigger: 'onEnemyKill', mode: 'add', value: '1' },
	{ trigger: 'onCritOrKill', mode: 'add', value: '1' },
];

let attacker: ReturnType<typeof hero>;
let tokens: Record<string, { name: string; actor: unknown; disposition: number }>;

const thunder = () => attacker.flags.nimble.chargePools['actor:thunder']?.current;

function place(uuid: string, actor: unknown, disposition: number) {
	tokens[uuid] = { name: uuid, actor, disposition };
	return uuid;
}

beforeEach(() => {
	vi.clearAllMocks();
	tokens = {};
	globals().fromUuidSync = vi.fn((uuid: string) => tokens[uuid] ?? null);
	globals().game.user = { id: 'gm', isGM: true };
	globals().game.users = { get: (id: string) => ({ id, isGM: id === 'gm' }) };
	globals().game.actors = { get: (id: string) => (id === 'hero' ? attacker : undefined) };
	globals().game.scenes = {
		get: () => ({
			tokens: { get: (id: string) => (id === 'hero-token' ? { disposition: FRIENDLY } : null) },
		}),
	};
	globals().game.settings = { get: () => true };
	globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
});

afterEach(() => {
	delete globals().game.settings;
});

describe('a refill for killing enemies', () => {
	it('adds once when one attack kills two enemies', async () => {
		attacker = hero([{ trigger: 'onEnemyKill', mode: 'add', value: '1' }]);
		const card = attack([
			place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE),
			place('Scene.scene.Token.wolf', creature('Wolf'), HOSTILE),
		]);

		await card.applyAllDamage();

		expect(thunder()).toBe(1);
	});

	it('adds nothing for the death of an ally, a neutral creature or a summoned ally', async () => {
		attacker = hero(KILL_REFILLS);
		const card = attack([
			place('Scene.scene.Token.kira', creature('Kira'), FRIENDLY),
			place('Scene.scene.Token.deer', creature('Deer'), NEUTRAL),
			place('Scene.scene.Token.spirit', creature('Summoned Spirit'), FRIENDLY),
		]);

		await card.applyAllDamage();

		expect(thunder()).toBe(0);
	});

	it('counts a creature that the enemy summoned, as its token is Hostile', async () => {
		attacker = hero([{ trigger: 'onEnemyKill', mode: 'add', value: '1' }]);
		const card = attack([place('Scene.scene.Token.imp', creature('Summoned Imp'), HOSTILE)]);

		await card.applyAllDamage();

		expect(thunder()).toBe(1);
	});

	it('adds nothing when the enemy does not die', async () => {
		attacker = hero(KILL_REFILLS);
		const card = attack([place('Scene.scene.Token.ogre', creature('Ogre', 30), HOSTILE)]);

		await card.applyAllDamage();

		expect(thunder()).toBe(0);
	});

	it('adds crit or kill once for a crit that kills, as the crit already gave it', async () => {
		// The use of the crit gave the 1 and recorded it on the card.
		attacker = hero([{ trigger: 'onCritOrKill', mode: 'add', value: '1' }], 1);
		const card = attack([place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE)], {
			isCritical: true,
			given: [{ poolId: 'actor:thunder', trigger: 'onCritOrKill', change: 1 }],
		});

		await card.applyAllDamage();

		expect(thunder()).toBe(1);
	});

	it('adds crit or kill for a crit that kills when the use did not give it', async () => {
		attacker = hero([{ trigger: 'onCritOrKill', mode: 'add', value: '1' }]);
		const card = attack([place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE)], {
			isCritical: true,
		});

		await card.applyAllDamage();

		expect(thunder()).toBe(1);
	});

	it('adds crit or kill for a crit that kills when the use gave only other refills', async () => {
		attacker = hero([{ trigger: 'onCritOrKill', mode: 'add', value: '1' }]);
		const card = attack([place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE)], {
			isCritical: true,
			given: [{ poolId: 'actor:other', trigger: 'onHit', change: 1 }],
		});

		await card.applyAllDamage();

		expect(thunder()).toBe(1);
	});

	it('adds crit or kill for a kill with no crit', async () => {
		attacker = hero([{ trigger: 'onCritOrKill', mode: 'add', value: '1' }]);
		const card = attack([place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE)]);

		await card.applyAllDamage();

		expect(thunder()).toBe(1);
	});

	it('adds nothing more when a later click of the same card kills another enemy', async () => {
		attacker = hero([{ trigger: 'onEnemyKill', mode: 'add', value: '1' }]);
		const goblin = place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE);
		const wolf = place('Scene.scene.Token.wolf', creature('Wolf'), HOSTILE);
		const card = attack([goblin]);

		await card.applyAllDamage();
		(card.system as unknown as { targets: string[] }).targets.push(wolf);
		await card.applyAllDamage();

		expect((tokens[wolf].actor as ReturnType<typeof creature>).system.attributes.hp.value).toBe(0);

		expect(thunder()).toBe(1);
	});

	it('tests the condition of the refill when it happens, and keeps the pool when it is false', async () => {
		attacker = hero([
			{ trigger: 'onEnemyKill', mode: 'add', value: '1', predicate: { self: 'transformed' } },
		]);
		const card = attack([place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE)]);

		await card.applyAllDamage();
		expect(thunder()).toBe(0);
		expect(attacker.flags.nimble.chargePools['actor:thunder']).toBeDefined();

		attacker.getDomain = () => new Set(['self:transformed']);
		const next = attack([place('Scene.scene.Token.wolf', creature('Wolf'), HOSTILE)]);
		await next.applyAllDamage();
		expect(thunder()).toBe(1);
	});

	it('keeps the kill refill of today: one for each creature that dies', async () => {
		attacker = hero([{ trigger: 'onKill', mode: 'add', value: '1' }]);
		const card = attack([
			place('Scene.scene.Token.goblin', creature('Goblin'), HOSTILE),
			place('Scene.scene.Token.wolf', creature('Wolf'), HOSTILE),
		]);
		Object.defineProperty(card, 'actor', { get: () => attacker });

		await card.applyAllDamage();

		const kills = globals().Hooks.call.mock.calls.filter(([name]) => name === 'nimbleKillApplied');
		expect(kills).toHaveLength(2);
	});
});
