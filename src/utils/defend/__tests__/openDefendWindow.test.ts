import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { defendOptionRule as rule } from '../../../../tests/fixtures/defendOption.js';
import { effectNamed, readItem } from '../../../../tests/fixtures/packContent.js';
import { rerollIsUsedByDefend, tickCost } from '../defendOptions.js';
import { defendWindowPlan } from '../openDefendWindow.js';

const TOKEN = 'Scene.s.Token.pip';

type Globals = { fromUuidSync: ReturnType<typeof vi.fn>; game: Record<string, unknown> };

const SAVED_GLOBALS = ['game', 'fromUuidSync'].map(
	(key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
);

function hero(rules: unknown[]) {
	return {
		uuid: 'Actor.pip',
		id: 'pip',
		name: 'Pip',
		type: 'character',
		system: { attributes: { armor: { value: 3 } } },
		rules,
	};
}

const DAMAGE = 17;

/** Mirrors the card: armor comes off, a halve takes half rounded up in place of armor, a miss is 0. */
const card = {
	id: 'm1',
	flavor: 'Club',
	system: { activation: { targets: { attackType: 'reach' } } },
	isMinionGroupAttackCard: () => false,
	cardDamage: {
		preview: vi.fn(
			(_token: string, defend: number | { armor?: number; zero?: boolean; halve?: boolean }) => {
				if (typeof defend === 'number') return DAMAGE - defend;
				if (defend.zero) return 0;
				if (defend.halve) return Math.ceil(DAMAGE / 2);
				return DAMAGE - (defend.armor ?? 0);
			},
		),
	},
};

function plan(rules: unknown[]) {
	return defendWindowPlan(card as never, {
		actor: hero(rules) as never,
		targetTokenUuid: TOKEN,
		interposes: [],
		defend: null,
	});
}

beforeEach(() => {
	const globals = globalThis as unknown as Globals;
	globals.fromUuidSync = vi.fn(() => null);
	globals.game = {
		combat: null,
		user: { isGM: false },
		i18n: { localize: (key: string) => key, format: (key: string) => key },
		settings: { get: () => false },
	};
});

afterEach(() => {
	for (const [key, descriptor] of SAVED_GLOBALS) {
		if (descriptor) Object.defineProperty(globalThis, key, descriptor);
		else Reflect.deleteProperty(globalThis, key);
	}
});

const MISDIRECTION = 'Item.misdirection:misdirection';
const INFUSION = 'Item.infusion:infusion';
const DECOY = 'Item.decoy:decoy';

function planWithDefendTicks() {
	return plan([
		rule({ id: 'misdirection', outcome: 'halve' }),
		rule({ id: 'infusion', bonus: 4 }),
		rule({ id: 'decoy', outcome: 'miss' }),
	]);
}

describe('defendWindowPlan', () => {
	describe('a Cannot use rule', () => {
		function stoppedPlan(actions: string[]) {
			const actor = {
				...hero([rule({ id: 'smoke', way: 'freeDefend' })]),
				system: {
					attributes: { armor: { value: 3 } },
					cannotUse: [{ actions, source: 'Heavy Chains' }],
				},
			};
			return defendWindowPlan(card as never, {
				actor: actor as never,
				targetTokenUuid: TOKEN,
				interposes: [
					{ id: 'e1', targetTokenUuid: 'Scene.s.Token.ally', tokenUuid: TOKEN } as never,
				],
				defend: null,
			});
		}
		const blockedOf = (actions: string[]) =>
			Object.fromEntries(
				stoppedPlan(actions).data.options.map((option) => [option.id, option.blocked]),
			);

		it('greys each row that needs a stopped reaction, with the reason, and picks the first open row', () => {
			const { data } = stoppedPlan(['defend']);

			expect(blockedOf(['defend'])).toEqual({
				defend: 'NIMBLE.cannotUse.reason',
				'free:Item.smoke:smoke': 'NIMBLE.cannotUse.reason',
				'interpose:e1': '',
				'both:e1': 'NIMBLE.cannotUse.reason',
			});
			expect(data.picked).toBe('interpose:e1');
		});

		it('keeps Defend open when only Interpose is stopped', () => {
			expect(blockedOf(['interpose'])).toMatchObject({
				defend: '',
				'interpose:e1': 'NIMBLE.cannotUse.reason',
				'both:e1': 'NIMBLE.cannotUse.reason',
			});
		});

		it('greys no row for a hero with no such rule', () => {
			const { data } = plan([]);
			expect(data.options.map((option) => option.blocked)).toEqual(['']);
			expect(data.picked).toBeUndefined();
		});
	});

	it.each([
		{ isIdentified: true, unidentified: 'Old Dagger', shown: 'Flametongue' },
		{ isIdentified: false, unidentified: 'Old Dagger', shown: 'Old Dagger' },
		{ isIdentified: false, unidentified: '', shown: '' },
	])(
		'names the attack $shown when isIdentified is $isIdentified',
		({ isIdentified, unidentified, shown }) => {
			const { game } = globalThis as unknown as Globals;
			game.i18n = {
				localize: (key: string) => key,
				format: (_key: string, data: Record<string, string>) => data.attack ?? '',
			};
			const objectCard = {
				...card,
				system: { ...card.system, name: { public: 'Flametongue', unidentified }, isIdentified },
			};

			const { data } = defendWindowPlan(objectCard as never, {
				actor: hero([]) as never,
				targetTokenUuid: TOKEN,
				interposes: [],
				defend: null,
			});

			expect(data.heading).toBe(shown);
		},
	);

	it('lists the "When you Defend" ticks', () => {
		const { data } = planWithDefendTicks();

		expect(data.ticks.map((tick) => tick.id)).toEqual([MISDIRECTION, INFUSION, DECOY]);
	});

	it('takes the hero armor off the damage with no tick', () => {
		const { data } = planWithDefendTicks();

		expect(data.takesWith('defend', [])).toBe(14);
	});

	it('adds the armor bonus of a tick to the hero armor', () => {
		const { data } = planWithDefendTicks();

		expect(data.takesWith('defend', [INFUSION])).toBe(10);
	});

	it('halves the damage on a halving tick', () => {
		const { data } = planWithDefendTicks();

		expect(data.takesWith('defend', [MISDIRECTION])).toBe(9);
	});

	it('halves the damage in place of the armor when an armor bonus is also ticked', () => {
		const { data } = planWithDefendTicks();

		expect(data.takesWith('defend', [MISDIRECTION, INFUSION])).toBe(9);
	});

	it('offers a miss as an alternative to normal defense while leaving other effects independent', () => {
		const { data } = planWithDefendTicks();
		expect(data.ticks.filter((tick) => tick.defenseChoice).map((tick) => tick.id)).toEqual([DECOY]);
		expect(data.takesWith('defend', [])).toBe(14);
		expect(data.takesWith('defend', [DECOY])).toBe(0);
	});

	it('takes no damage when a tick makes the attack miss', () => {
		const { data } = planWithDefendTicks();

		expect(data.takesWith('defend', [MISDIRECTION, DECOY])).toBe(0);
	});

	it('gives a free Defend its own row, with its own effect', () => {
		const { data, rows } = plan([rule({ id: 'slipstream', way: 'freeDefend', outcome: 'miss' })]);

		const free = data.options.find((option) => option.id === 'free:Item.slipstream:slipstream');
		expect(free).toMatchObject({ title: 'slipstream', defend: true, takes: 0 });
		expect(rows.get(free?.id ?? '')?.way).toBe('free');
	});

	it('shows a free Defend that needs an Interpose only with one', () => {
		const { data } = plan([rule({ id: 'paragon', way: 'freeDefend', withInterpose: true })]);
		expect(data.options.map((option) => option.id)).toEqual(['defend']);
	});

	describe('a Defend for the whole round', () => {
		const roundMark = {
			combatId: 'combat-1',
			round: 2,
			turn: 0,
			label: 'Whirling Defense',
			armorBonus: 2,
			outcome: 'none',
			messageId: 'm0',
			recordId: 'r0',
		};

		function planWithMark(effect: Record<string, unknown>, turn = 0) {
			const pip = { id: 'c-pip', actorId: 'pip', tokenId: 'pip-token' };
			const turns = [{ id: 'c-ogre' }, pip];
			(globalThis as unknown as Globals).game.combat = {
				id: 'combat-1',
				started: true,
				round: 2,
				turn,
				turns,
				combatants: { find: (fn: (c: unknown) => boolean) => [pip].find(fn) },
			};
			return defendWindowPlan(card as never, {
				actor: { ...hero([]), effects: [effect] } as never,
				targetTokenUuid: TOKEN,
				interposes: [],
				defend: null,
			});
		}

		it('reads the mark from the Timed Effect on the hero', () => {
			const { data, rows } = planWithMark({
				id: 'e1',
				flags: { [SYSTEM_ID]: { roundDefend: roundMark } },
			});

			const round = data.options.find((option) => option.id === 'round');
			expect(round).toMatchObject({ defend: true, takes: 12 });
			expect(rows.get('round')?.whole).toMatchObject({ label: 'Whirling Defense', recordId: 'r0' });
		});

		it('has no round row once the hero turn has begun', () => {
			const { data } = planWithMark(
				{ id: 'e1', flags: { [SYSTEM_ID]: { roundDefend: roundMark } } },
				1,
			);

			expect(data.options.map((option) => option.id)).not.toContain('round');
		});

		it('has no round row when the effect is turned off', () => {
			const { data } = planWithMark({
				id: 'e1',
				disabled: true,
				flags: { [SYSTEM_ID]: { roundDefend: roundMark } },
			});

			expect(data.options.map((option) => option.id)).not.toContain('round');
		});
	});

	describe('the cost of an Interpose', () => {
		function interposeCost(source: 'baseline' | 'rule') {
			const { data } = defendWindowPlan(card as never, {
				actor: hero([]) as never,
				targetTokenUuid: null,
				interposes: [
					{
						id: 'interpose-1',
						kind: 'redirectToSelf',
						source,
						actorUuid: 'Actor.pip',
						tokenUuid: TOKEN,
						targetTokenUuid: 'Scene.s.Token.ally',
					},
				] as never,
				defend: null,
			});
			return data.options.find((option) => option.id === 'interpose:interpose-1')?.cost;
		}

		it('is 1 action for the baseline Interpose', () => {
			expect(interposeCost('baseline')).toBe('NIMBLE.chat.defend.actionsOne');
		});

		it('is 1 action for an Interpose that a rule gives a longer range', () => {
			expect(interposeCost('rule')).toBe('NIMBLE.chat.defend.actionsOne');
		});
	});

	describe('a tick that uses a reroll', () => {
		const fearsome = () => rule({ id: 'fearsome', useReroll: true, alsoInterpose: true });
		const interpose = {
			id: 'interpose-1',
			source: 'baseline',
			tokenUuid: TOKEN,
			targetTokenUuid: 'Scene.s.Token.ally',
		};

		function interposePlan(rules: unknown[]) {
			return defendWindowPlan(card as never, {
				actor: hero(rules) as never,
				targetTokenUuid: null,
				interposes: [interpose] as never,
				defend: null,
			});
		}

		it('is not shown when its reroll is not on the card and no Interpose can bring it', () => {
			const { data } = plan([fearsome()]);
			expect(data.ticks).toEqual([]);
		});

		it('goes with an Interpose before its reroll is on the card', () => {
			const { data } = interposePlan([fearsome()]);
			const tickIds = (id: string) => data.options.find((option) => option.id === id)?.tickIds;

			expect(data.ticks.map((tick) => tick.id)).toEqual(['Item.fearsome:fearsome']);
			expect(tickIds('interpose:interpose-1')).toEqual(['Item.fearsome:fearsome']);
			expect(tickIds('both:interpose-1')).toEqual(['Item.fearsome:fearsome']);
		});

		it('goes with an Interpose alone also when it does not reroll', () => {
			const { data } = interposePlan([rule({ id: 'bunny', alsoInterpose: true })]);
			const tickIds = (id: string) => data.options.find((option) => option.id === id)?.tickIds;

			expect(tickIds('interpose:interpose-1')).toEqual(['Item.bunny:bunny']);
		});

		it('with "only when you Interpose", is left off the rows that have no Interpose', () => {
			const faceMe = rule({ id: 'faceMe', alsoInterpose: true, withInterpose: true });
			const free = rule({ id: 'slip', way: 'freeDefend' });
			const { data } = defendWindowPlan(card as never, {
				actor: hero([faceMe, free]) as never,
				targetTokenUuid: TOKEN,
				interposes: [interpose] as never,
				defend: null,
			});
			const tickIds = (id: string) => data.options.find((option) => option.id === id)?.tickIds;

			expect(tickIds('defend')).toEqual([]);
			expect(tickIds('free:Item.slip:slip')).toEqual([]);
			expect(tickIds('interpose:interpose-1')).toEqual(['Item.faceMe:faceMe']);
			expect(tickIds('both:interpose-1')).toEqual(['Item.faceMe:faceMe']);
		});

		it('with "only when you Interpose" and no Interpose, is not shown', () => {
			const { data } = plan([rule({ id: 'faceMe', alsoInterpose: true, withInterpose: true })]);
			expect(data.ticks).toEqual([]);
		});

		it('goes with only an Interpose and a Defend when the option does not say "also when you Interpose"', () => {
			const { data } = interposePlan([rule({ id: 'pocket', useReroll: true })]);
			const tickIds = (id: string) => data.options.find((option) => option.id === id)?.tickIds;

			expect(tickIds('interpose:interpose-1')).toEqual([]);
			expect(tickIds('both:interpose-1')).toEqual(['Item.pocket:pocket']);
		});
	});
});

describe('Fearsome on the effect of a form', () => {
	const actorTransformEffect = effectNamed(
		readItem('packs/classFeatures/core/stormshifter/direbeast-form/fearsome-beast.json'),
		'Fearsome Beast',
	);
	const actorTransformRule = (type: string) =>
		(actorTransformEffect.system.rules as Record<string, unknown>[]).find(
			(each) => each.type === type,
		) ?? {};
	const rerollCost = {
		chargePoolIdentifier: '',
		chargeCost: 1,
		manaCost: Number(actorTransformRule('reroll').manaCost),
		woundCost: 0,
		heroicReaction: '',
	};
	const ACTOR_TRANSFORM_EFFECT = 'Actor.pip.ActiveEffect.form';

	function fearsomeOnActorTransform({ on = true } = {}) {
		const form = {
			uuid: ACTOR_TRANSFORM_EFFECT,
			documentName: 'ActiveEffect',
			name: 'Fearsome Beast',
			modifiesActor: on,
			getDomain: () => new Set(),
			rules: new Map<string, unknown>(),
		};
		const defend = rule({
			...actorTransformRule('defendOption'),
			id: 'defend',
			parentDocument: form,
		});
		const reroll = { ...actorTransformRule('reroll'), id: 'reroll', rollUseCost: rerollCost };
		form.rules.set('defend', defend);
		form.rules.set('reroll', reroll);
		return { form, defend };
	}
	const TICK = `${ACTOR_TRANSFORM_EFFECT}:defend`;
	const attackOnPip = {
		...card,
		system: {
			...card.system,
			incomingReactions: [
				{
					kind: 'reroll',
					used: false,
					itemUuid: ACTOR_TRANSFORM_EFFECT,
					ruleId: 'reroll',
					targetTokenUuid: TOKEN,
				},
			],
		},
	};
	const interpose = {
		id: 'interpose-1',
		source: 'baseline',
		tokenUuid: TOKEN,
		targetTokenUuid: 'Scene.s.Token.ally',
	};
	const tickIds = (data: ReturnType<typeof defendWindowPlan>['data'], id: string) =>
		data.options.find((option) => option.id === id)?.tickIds;

	it("is a tick of the Defend row when the form's reroll is on the card, at the reroll's cost", () => {
		const { defend } = fearsomeOnActorTransform();
		const { data } = defendWindowPlan(attackOnPip as never, {
			actor: hero([defend]) as never,
			targetTokenUuid: TOKEN,
			interposes: [],
			defend: null,
		});

		expect(tickIds(data, 'defend')).toEqual([TICK]);
		expect(tickCost(defend as never, attackOnPip, TOKEN)).toBe(rerollCost);
	});

	it('goes with an Interpose alone, and with an Interpose and a Defend', () => {
		const { defend } = fearsomeOnActorTransform();
		const { data } = defendWindowPlan(card as never, {
			actor: hero([defend]) as never,
			targetTokenUuid: null,
			interposes: [interpose] as never,
			defend: null,
		});

		expect(tickIds(data, 'interpose:interpose-1')).toEqual([TICK]);
		expect(tickIds(data, 'both:interpose-1')).toEqual([TICK]);
	});

	it("hides the card's own reroll prompt while the form is on, and not when it is off", () => {
		const globals = globalThis as unknown as Globals;
		for (const on of [true, false]) {
			const { form } = fearsomeOnActorTransform({ on });
			globals.fromUuidSync = vi.fn((uuid: string) =>
				uuid === ACTOR_TRANSFORM_EFFECT ? form : null,
			);

			expect(rerollIsUsedByDefend(ACTOR_TRANSFORM_EFFECT)).toBe(on);
		}
	});
});
