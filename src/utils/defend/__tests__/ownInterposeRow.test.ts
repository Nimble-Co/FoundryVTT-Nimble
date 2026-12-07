import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DefendWindowData } from '#types/components/DefendDialog.d.ts';
import { defendWindowPlan } from '../openDefendWindow.js';

const EN = JSON.parse(readFileSync('public/lang/en.json', 'utf8')) as Record<string, unknown>;
const words = (key: string) =>
	(key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown>)?.[part], EN) as
		| string
		| undefined) ?? key;

const BRAM = 'Scene.s.Token.bram';
const TESSA = 'Scene.s.Token.tessa';
const WINDBORNE = 'Actor.tessa.Item.windborne';
const FEARSOME_ITEM = 'Actor.tessa.Item.fearsome';
const FEARSOME_EFFECT = `${FEARSOME_ITEM}.ActiveEffect.fx`;
const ROW = `freeboth:${WINDBORNE}:windborne:w1`;
const FEARSOME_TICK = `${FEARSOME_EFFECT}:fearsome`;

const SAVED = ['game', 'fromUuidSync'].map(
	(key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
);

function defendRule(fields: Record<string, unknown>) {
	return {
		id: String(fields.id),
		type: 'defendOption',
		label: String(fields.id),
		parentDocument: {
			uuid: `Item.${String(fields.id)}`,
			name: String(fields.id),
			getDomain: () => new Set(),
		},
		way: 'withDefend',
		attackDelivery: 'any',
		outcome: 'none',
		reminder: '',
		attackerEffectId: '',
		wholeRound: false,
		withInterpose: false,
		alsoInterpose: false,
		useReroll: false,
		useItem: false,
		items: [],
		resolveInterposeRange: () => 0,
		optionCost: {
			chargePoolIdentifier: '',
			chargeCost: 1,
			manaCost: 0,
			woundCost: 0,
			actionCost: 0,
			heroicReaction: '',
		},
		appliesTo: () => true,
		resolveArmorBonus: () => 0,
		...fields,
	};
}

/** Windborne Protector: a free Defend row with its own Interpose of 12, that uses Fearsome Beast first. */
function windborne(fields: Record<string, unknown> = {}) {
	return defendRule({
		id: 'windborne',
		label: 'Windborne Protector',
		way: 'freeDefend',
		withInterpose: true,
		parentDocument: {
			uuid: WINDBORNE,
			name: 'Windborne Protector',
			documentName: 'Item',
			getDomain: () => new Set(),
		},
		resolveInterposeRange: () => 12,
		items: [{ identifier: 'fearsome-beast', name: 'Fearsome Beast', img: null, uuid: null }],
		optionCost: {
			chargePoolIdentifier: 'windborne-protector',
			chargeCost: 1,
			manaCost: 2,
			woundCost: 0,
			actionCost: 1,
			heroicReaction: '',
		},
		...fields,
	});
}

/** The Fearsome Beast item: its Form effect has the Fearsome tick, which the hero gets after the shift. */
function fearsomeBeast() {
	const effect = {
		id: 'fx',
		uuid: FEARSOME_EFFECT,
		documentName: 'ActiveEffect',
		name: 'Fearsome Beast',
		transfer: false,
		system: { transformation: { creatureChoice: 'none' } },
		rules: new Map<string, unknown>(),
	};
	effect.rules.set(
		'fearsome',
		defendRule({
			id: 'fearsome',
			label: 'Fearsome',
			useReroll: true,
			alsoInterpose: true,
			parentDocument: effect,
		}),
	);
	return {
		id: 'fearsome',
		uuid: FEARSOME_ITEM,
		name: 'Fearsome Beast',
		type: 'feature',
		system: { identifier: 'fearsome-beast', featureType: 'class' },
		effects: [effect],
	};
}

function tessa({
	rules = [windborne()] as unknown[],
	cannotUse = [] as unknown[],
	effects = [],
} = {}) {
	return {
		uuid: 'Actor.tessa',
		id: 'tessa',
		name: 'Tessa',
		type: 'character',
		system: { attributes: { armor: { value: 5 } }, cannotUse },
		rules,
		items: [fearsomeBeast()],
		effects,
	};
}

const normalInterpose = {
	id: 'n1',
	kind: 'redirectToSelf',
	source: 'baseline',
	tokenUuid: TESSA,
	targetTokenUuid: BRAM,
	ruleId: '',
	itemUuid: '',
	used: false,
};
const ownInterpose = {
	...normalInterpose,
	id: 'w1',
	source: 'rule',
	ruleId: 'windborne',
	itemUuid: WINDBORNE,
	label: 'Windborne Protector',
};

const card = {
	id: 'm1',
	flavor: 'Rip Apart',
	system: { activation: { targets: { attackType: 'reach' } } },
	isMinionGroupAttackCard: () => false,
	cardDamage: {
		preview: (_token: string, defend: number | { armor?: number }) =>
			7 - (typeof defend === 'number' ? defend : (defend.armor ?? 0)),
	},
};

function windowFor(interposes: unknown[], actor = tessa()): DefendWindowData {
	return defendWindowPlan(card as never, {
		actor: actor as never,
		targetTokenUuid: null,
		interposes: interposes as never,
		defend: null,
	}).data;
}

const rowsOf = (data: DefendWindowData) =>
	data.options.map(({ id, title, cost, note, blocked }) => ({ id, title, cost, note, blocked }));
const rowOf = (data: DefendWindowData, id: string) =>
	data.options.find((option) => option.id === id);

beforeEach(() => {
	const globals = globalThis as Record<string, unknown>;
	globals.fromUuidSync = vi.fn(() => null);
	globals.game = {
		combat: null,
		user: { isGM: false },
		i18n: {
			localize: words,
			format: (key: string, data: Record<string, string>) =>
				words(key).replace(/\{(\w+)\}/g, (_match, name: string) => data[name] ?? ''),
		},
		settings: { get: () => false },
	};
});

afterEach(() => {
	for (const [key, descriptor] of SAVED) {
		if (descriptor) Object.defineProperty(globalThis, key, descriptor);
		else Reflect.deleteProperty(globalThis, key);
	}
});

describe('a Defend Option row with its own Interpose', () => {
	it('at 2 spaces, shows the normal Interpose rows and this row, which says what it costs and does', () => {
		expect(rowsOf(windowFor([normalInterpose, ownInterpose]))).toEqual([
			expect.objectContaining({ id: 'interpose:n1', title: 'Interpose', cost: '1 action' }),
			expect.objectContaining({ id: 'both:n1', title: 'Interpose and Defend' }),
			{
				id: ROW,
				title: 'Interpose and Defend (Windborne Protector)',
				cost: '1 action and 2 mana. Armor 5.',
				note: 'You become a Fearsome Beast first. Works up to 12 spaces away.',
				blocked: '',
			},
		]);
	});

	it('beyond 2 spaces, shows only this row', () => {
		expect(windowFor([ownInterpose]).options.map((option) => option.id)).toEqual([ROW]);
	});

	it('names the ally only when the hero can Interpose for more than one', () => {
		const other = { ...normalInterpose, id: 'n2', targetTokenUuid: 'Scene.s.Token.kira' };

		expect(rowOf(windowFor([normalInterpose, other, ownInterpose]), ROW)?.title).toBe(
			'Interpose for  and Defend (Windborne Protector)',
		);
	});

	it('shows the ticks of the Form that it starts, only on this row', () => {
		const data = windowFor([normalInterpose, ownInterpose]);

		expect(rowOf(data, ROW)?.tickIds).toEqual([FEARSOME_TICK]);
		expect(rowOf(data, 'both:n1')?.tickIds).toEqual([]);
		expect(data.ticks).toEqual([expect.objectContaining({ id: FEARSOME_TICK, label: 'Fearsome' })]);
	});

	it('is not available when Interpose or Defend is already used this round', () => {
		for (const used of ['interpose', 'defend']) {
			const combatant = {
				id: 'c1',
				tokenId: 'tessa',
				actorId: 'tessa',
				system: { actions: { heroic: { [`${used}Available`]: false } } },
			};
			const globals = globalThis as Record<string, any>;
			globals.game.combat = {
				started: true,
				combatants: { find: (test: (each: unknown) => boolean) => [combatant].find(test) },
			};
			globals.fromUuidSync = vi.fn((uuid: string) =>
				uuid === TESSA ? { id: 'tessa', actor: null } : null,
			);

			expect(rowOf(windowFor([ownInterpose]), ROW)?.blocked).toBe(
				'Interpose or Defend is already used this round.',
			);
		}
	});

	it('in Beast of Nightmares, is open, while the normal Interpose rows stay greyed', () => {
		const nightmare = {
			id: 'nightmare',
			active: true,
			system: {
				form: { creature: { name: 'Beast of Nightmares' }, identifier: 'beast-of-nightmares' },
			},
		};
		const actor = tessa({
			effects: [nightmare] as never,
			cannotUse: [
				{ actions: ['defend', 'interpose'], source: 'Beast of Nightmares', formId: 'nightmare' },
			],
		});
		const blocked = Object.fromEntries(
			windowFor([normalInterpose, ownInterpose], actor).options.map((row) => [row.id, row.blocked]),
		);

		expect(blocked).toEqual({
			'interpose:n1': 'Beast of Nightmares: you cannot use Interpose.',
			'both:n1': 'Beast of Nightmares: you cannot use Interpose.',
			[ROW]: '',
		});
	});

	it('is greyed by a Cannot use rule from anything other than the current Form', () => {
		const actor = tessa({
			cannotUse: [{ actions: ['defend'], source: 'Heavy Chains' }],
		});

		expect(rowOf(windowFor([ownInterpose], actor), ROW)?.blocked).toBe(
			'Heavy Chains: you cannot use Defend.',
		);
	});

	it('leaves a row with the normal Interpose as before: the Interpose action and a free Defend', () => {
		const paragon = defendRule({
			id: 'paragon',
			label: 'Glorious Paragon',
			way: 'freeDefend',
			withInterpose: true,
		});
		const data = windowFor([normalInterpose], tessa({ rules: [paragon] }));

		expect(rowsOf(data).at(-1)).toEqual({
			id: 'freeboth:Item.paragon:paragon:n1',
			title: 'Interpose and Defend (Glorious Paragon)',
			cost: '1 action. No action. Armor 5.',
			note: '',
			blocked: '',
		});
	});
});
