import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID, systemHookName } from '#system';
import { NimbleChatMessage } from '../chatMessage.js';

/**
 * A Damage Outcome step that the creature that uses the item takes: on a missed attack, a button
 * deals the same roll to the user, once, through the normal damage path.
 */

type TestGlobals = {
	fromUuidSync: ReturnType<typeof vi.fn>;
	game: { user: { id?: string; isGM: boolean }; users?: { get(id: string): unknown } };
	Hooks: { call: ReturnType<typeof vi.fn>; callAll: ReturnType<typeof vi.fn> };
	ui: { notifications: { info: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> } };
};

const globals = () => globalThis as unknown as TestGlobals;

const HERO_TOKEN = 'Scene.scene.Token.hero';
const TARGET_TOKEN = 'Scene.scene.Token.target';

function creature(name: string, damageResistances: string[] = []) {
	const actor = {
		name,
		applyDamage: vi.fn(async (amount: number) => {
			actor.system.attributes.hp.value = Math.max(0, actor.system.attributes.hp.value - amount);
		}),
		testUserPermission: vi.fn((user: { id: string }) => user.id === 'owner'),
		system: {
			attributes: {
				armor: 'none',
				hp: { value: 30, temp: 0, max: 30 },
				damageResistances,
				damageImmunities: [],
				damageVulnerabilities: [],
			},
			damageReductions: [],
		},
		effects: [],
		deleteEmbeddedDocuments: vi.fn(),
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

/** Thunderfang with Supercharge: the targets take Supercharge on a hit, the user on a miss. */
function supercharged({ isMiss = true } = {}) {
	const card = new NimbleChatMessage({
		type: 'feature',
		speaker: { scene: 'scene', token: 'hero', actor: 'hero' },
		system: {
			targets: [TARGET_TOKEN],
			isCritical: false,
			isMiss,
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
					{
						id: 'super',
						type: 'damage',
						damageType: 'lightning',
						formula: '(@cost.mana)d8',
						parentNode: null,
						parentContext: null,
						roll: rolled(9),
						on: {
							hit: [
								{
									id: 'super-hit',
									type: 'damageOutcome',
									outcome: 'fullDamage',
									parentNode: 'super',
									parentContext: 'hit',
								},
							],
							miss: [
								{
									id: 'super-miss',
									type: 'damageOutcome',
									outcome: 'fullDamage',
									recipient: 'self',
									parentNode: 'super',
									parentContext: 'miss',
								},
							],
						},
					},
				],
			},
		},
	} as unknown as ChatMessage.CreateData);
	const flags: Record<string, Record<string, unknown>> = { [SYSTEM_ID]: {} };
	Object.assign(card, {
		id: 'card',
		flags,
		update: vi.fn().mockResolvedValue(card),
		setFlag: vi.fn(async (scope: string, key: string, value: unknown) => {
			foundry.utils.setProperty(flags, `${scope}.${key}`, value);
			return card;
		}),
	});
	return card;
}

let hero: ReturnType<typeof creature>;
let target: ReturnType<typeof creature>;

beforeEach(() => {
	vi.clearAllMocks();
	hero = creature('Hero', ['lightning']);
	target = creature('Target');
	globals().fromUuidSync = vi.fn((uuid: string) => {
		if (uuid === HERO_TOKEN) return { name: 'Hero', actor: hero };
		if (uuid === TARGET_TOKEN) return { name: 'Target', actor: target };
		return null;
	});
	globals().game.user = { id: 'gm', isGM: true };
	globals().game.users = { get: (id: string) => ({ id, isGM: id === 'gm' }) };
	globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
});

describe('damage that the user takes on a miss', () => {
	it('deals the same roll to the user, after their own resistance', async () => {
		const card = supercharged();

		expect(card.cardDamage.userDamage('super-miss')).toMatchObject({
			amount: 5,
			taken: null,
			mayTake: true,
		});
		await card.applyUserDamage('super-miss');

		// 9 lightning, halved by the hero's resistance and rounded up.
		expect(hero.applyDamage).toHaveBeenCalledTimes(1);
		expect(hero.applyDamage).toHaveBeenCalledWith(5);
		expect(target.applyDamage).not.toHaveBeenCalled();
		expect(card.cardDamage.userDamage('super-miss')).toMatchObject({ amount: 5, taken: 5 });
	});

	it('counts as taking damage, so other rules can react', async () => {
		await supercharged().applyUserDamage('super-miss');

		expect(globals().Hooks.callAll).toHaveBeenCalledWith(
			systemHookName('damageApplied'),
			expect.objectContaining({
				targetActor: hero,
				damageTypes: ['lightning'],
				isMiss: false,
				selfInflicted: true,
			}),
		);
	});

	it('is not an attack: no attacker, and no kill when it drops the user to 0', async () => {
		hero.system.attributes.hp.value = 3;

		await supercharged().applyUserDamage('super-miss');

		expect(hero.applyDamage).toHaveBeenCalledWith(5);
		expect(globals().Hooks.callAll).toHaveBeenCalledWith(
			systemHookName('damageApplied'),
			expect.objectContaining({ sourceActor: null, sourceItem: null }),
		);
		expect(globals().Hooks.call).not.toHaveBeenCalledWith(
			'nimbleKillApplied',
			expect.anything(),
			expect.anything(),
		);
	});

	it('is not part of the damage of the targets', async () => {
		const card = supercharged();

		await card.applyAllDamage();

		expect(target.applyDamage).not.toHaveBeenCalled();
		expect(hero.applyDamage).not.toHaveBeenCalled();
	});

	it('deals nothing on a second click, or from an old copy of the card', async () => {
		const card = supercharged();
		await card.applyUserDamage('super-miss');
		await card.applyUserDamage('super-miss');

		expect(hero.applyDamage).toHaveBeenCalledTimes(1);
	});

	it('deals nothing once a reroll makes the attack hit', async () => {
		const card = supercharged({ isMiss: false });

		expect(card.cardDamage.userDamage('super-miss')).toBeNull();
		await card.applyUserDamage('super-miss');

		expect(hero.applyDamage).not.toHaveBeenCalled();
	});

	it('waits while a roll still has a result to keep', async () => {
		const card = supercharged();
		vi.spyOn(card.cardRerolls, 'pendingKeep').mockReturnValue({} as never);

		await card.applyUserDamage('super-miss');

		expect(hero.applyDamage).not.toHaveBeenCalled();
	});

	it('deals it for a player who owns the user, and not for another player', async () => {
		const card = supercharged();

		await card.applyUserDamageRequested('super-miss', { userId: 'other', viaSocket: true });
		expect(hero.applyDamage).not.toHaveBeenCalled();

		await card.applyUserDamageRequested('super-miss', { userId: 'owner', viaSocket: true });
		expect(hero.applyDamage).toHaveBeenCalledWith(5);
	});

	it("lets only the GM and the user's owner click", () => {
		globals().game.user = { id: 'other', isGM: false };
		expect(supercharged().cardDamage.userDamage('super-miss')?.mayTake).toBe(false);

		Object.assign(hero, { isOwner: true });
		expect(supercharged().cardDamage.userDamage('super-miss')?.mayTake).toBe(true);
	});
});
