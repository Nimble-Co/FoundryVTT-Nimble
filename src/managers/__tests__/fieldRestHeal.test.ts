import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { healWithHitDice } from '#utils/actor/healWithHitDice.js';
import { HitDiceManager } from '../HitDiceManager.js';
import { RestManager } from '../RestManager.js';

/** The faces each die size rolls next, in order. A die with no face left rolls 1. */
let nextFaces: Record<number, number[]> = {};

function rollFace(faces: number, maximize: boolean): number {
	if (maximize) return faces;
	return nextFaces[faces]?.shift() ?? 1;
}

function totalOf(formula: string, maximize: boolean): number {
	const arithmetic = formula.replace(/(\d+)d(\d+)(khn1)?/g, (_match, count, faces, keepHighest) => {
		const results = Array.from({ length: Number(count) }, () => rollFace(Number(faces), maximize));
		return String(keepHighest ? Math.max(...results) : results.reduce((a, b) => a + b, 0));
	});
	return new Function(`return (${arithmetic})`)() as number;
}

class FakeRoll {
	formula: string;
	total = 0;

	constructor(formula: string) {
		this.formula = formula;
	}

	async roll({ maximize = false } = {}) {
		this.total = totalOf(this.formula, maximize);
		return this;
	}

	async evaluate(options: { maximize?: boolean } = {}) {
		return this.roll(options);
	}
}

const create = vi.fn();

interface HeroOptions {
	hp?: number;
	maxHp?: number;
	strength?: number;
	hitDice?: Record<number, { current: number; temporary?: number }>;
	maximizeHitDice?: boolean;
	hitDiceAdvantageRules?: Array<{ id: string; label: string; condition: string }>;
	fieldRestBonuses?: Array<{ id: string; label: string; source: string | null; amount: number }>;
}

/** A Fighter 3 (d8) / Mage 2 (d6) hero. */
function multiclassHero(options: HeroOptions = {}) {
	const hpWrites: number[] = [];
	const system = {
		abilities: { strength: { mod: options.strength ?? 2 } },
		attributes: {
			hp: { value: options.hp ?? 10, max: options.maxHp ?? 40, temp: 0 },
			wounds: { value: 0 },
			hitDice: options.hitDice ?? { 8: { current: 3 }, 6: { current: 2 } },
			bonusHitDice: [],
			maximizeHitDice: options.maximizeHitDice ?? false,
			hitDiceAdvantageRules: options.hitDiceAdvantageRules ?? [],
			fieldRestBonuses: options.fieldRestBonuses ?? [],
		},
		resources: { mana: { current: 0, max: 0 }, inspiration: false },
	};
	const writeHp = (value: number) => {
		const next = Math.min(Math.max(value, 0), system.attributes.hp.max);
		if (next === system.attributes.hp.value) return;
		hpWrites.push(next);
		system.attributes.hp.value = next;
	};
	const actor = {
		name: 'Brann',
		img: '',
		type: 'character',
		ownership: {},
		classes: {
			fighter: { system: { hitDieSize: 8, classLevel: 3 } },
			mage: { system: { hitDieSize: 6, classLevel: 2 } },
		},
		system,
		hpWrites,
		HitDiceManager: undefined as unknown as HitDiceManager,
		async update(changes: Record<string, unknown>) {
			for (const [path, value] of Object.entries(changes)) {
				if (path === 'system.attributes.hp.value') {
					writeHp(value as number);
					continue;
				}
				foundry.utils.setProperty(actor, path, value);
			}
		},
		updateEmbeddedDocuments: vi.fn(),
		async setCurrentHP(value: number) {
			writeHp(value);
		},
		async applyHealing(healing: number) {
			writeHp(system.attributes.hp.value + healing);
			return null;
		},
	};
	actor.HitDiceManager = new HitDiceManager(actor as never);
	return actor;
}

type Hero = ReturnType<typeof multiclassHero>;

async function fieldRest(actor: Hero, data: Partial<RestManager.Data>) {
	await new RestManager(actor as never, {
		restType: 'field',
		skipChatCard: false,
		...data,
	}).rest();
}

function fieldRestCard() {
	expect(create).toHaveBeenCalledOnce();
	return create.mock.calls[0][0].system as Record<string, unknown>;
}

beforeEach(() => {
	nextFaces = {};
	vi.stubGlobal('Roll', FakeRoll);
	vi.stubGlobal('ChatMessage', { create, getSpeaker: () => ({}) });
	vi.stubGlobal('CONFIG', { ...CONFIG, sounds: { dice: '' } });
});

afterEach(() => {
	create.mockReset();
	vi.unstubAllGlobals();
});

describe('Field Rest heal', () => {
	it('heals once for dice of two sizes, with the total of both', async () => {
		const actor = multiclassHero();
		nextFaces = { 8: [5, 4], 6: [3] };

		await fieldRest(actor, { selectedHitDice: { 8: 2, 6: 1 } });

		// d8: (5 + 2) + (4 + 2), d6: (3 + 2)
		expect(actor.hpWrites).toEqual([28]);
		const card = fieldRestCard();
		expect(card.totalHealing).toBe(18);
		expect(card.hitDiceSpent).toEqual({ 8: 2, 6: 1 });
		expect(actor.system.attributes.hitDice[8].current).toBe(1);
		expect(actor.system.attributes.hitDice[6].current).toBe(1);
	});

	it('spends temporary Hit Dice first', async () => {
		const actor = multiclassHero({
			hitDice: { 8: { current: 5, temporary: 2 }, 6: { current: 2 } },
		});

		await fieldRest(actor, { selectedHitDice: { 8: 1 } });

		expect(actor.system.attributes.hitDice[8]).toEqual({ current: 4, temporary: 1 });
	});

	it('stops at max HP, and the card shows the full roll', async () => {
		const actor = multiclassHero({ hp: 35, maxHp: 40 });
		nextFaces = { 8: [6] };

		await fieldRest(actor, { selectedHitDice: { 8: 1 } });

		expect(actor.hpWrites).toEqual([40]);
		expect(fieldRestCard().totalHealing).toBe(8);
	});

	it('Make Camp gives each die its maximum', async () => {
		const actor = multiclassHero();

		await fieldRest(actor, { makeCamp: true, selectedHitDice: { 8: 1, 6: 1 } });

		// (8 + 2) + (6 + 2)
		expect(actor.hpWrites).toEqual([28]);
		const card = fieldRestCard();
		expect(card.totalHealing).toBe(18);
		expect(card.wasMaximized).toBe(true);
		expect(card.restType).toBe('makeCamp');
	});

	it('a Maximize Hit Dice rule gives each die its maximum', async () => {
		const actor = multiclassHero({ maximizeHitDice: true });

		await fieldRest(actor, { selectedHitDice: { 6: 2 } });

		expect(actor.hpWrites).toEqual([26]);
		expect(fieldRestCard().wasMaximized).toBe(true);
	});

	it('an active advantage rule keeps the higher of two dice for each Hit Die', async () => {
		const actor = multiclassHero({
			hitDiceAdvantageRules: [{ id: 'wild', label: 'Wild One', condition: 'in the wild' }],
		});
		nextFaces = { 8: [2, 7, 6, 1] };

		await fieldRest(actor, { selectedHitDice: { 8: 2 }, activeAdvantageRuleIds: ['wild'] });

		// (7 + 2) + (6 + 2)
		expect(actor.hpWrites).toEqual([27]);
		const card = fieldRestCard();
		expect(card.hadAdvantage).toBe(true);
		expect(card.advantageSource).toBe('Wild One - in the wild');
	});

	it('a rest with no Hit Dice spent does not change HP', async () => {
		const actor = multiclassHero();

		await fieldRest(actor, { selectedHitDice: { 8: 0 } });

		expect(actor.hpWrites).toEqual([]);
		expect(fieldRestCard().totalHealing).toBe(0);
		expect(actor.system.attributes.hitDice[8].current).toBe(3);
	});

	it('with "apply to HP" off, the dice are spent and HP does not change', async () => {
		const actor = multiclassHero();

		const heal = await healWithHitDice(actor as never, {
			spent: { 8: 1 },
			rolls: [{ total: 7 }],
			applyToHP: false,
		});

		expect(heal).toMatchObject({ rolled: 7, healed: 0 });
		expect(actor.hpWrites).toEqual([]);
		expect(actor.system.attributes.hitDice[8].current).toBe(2);
	});
});

describe('Field Rest bonus', () => {
	const song = { id: 'song', label: 'Song of Rest', source: 'Lia', amount: 3 };

	it('adds its HP once, not once for each die', async () => {
		const actor = multiclassHero({ fieldRestBonuses: [song] });
		nextFaces = { 8: [5, 4] };

		await fieldRest(actor, { selectedHitDice: { 8: 2 } });

		// (5 + 2) + (4 + 2) + 3
		expect(actor.hpWrites).toEqual([26]);
		const card = fieldRestCard();
		expect(card.totalHealing).toBe(13);
		expect(card.bonuses).toEqual([{ label: 'Song of Rest', source: 'Lia', amount: 3 }]);
	});

	it('heals when the dice roll 0', async () => {
		const actor = multiclassHero({ strength: -1, fieldRestBonuses: [song] });
		nextFaces = { 8: [1] };

		await fieldRest(actor, { selectedHitDice: { 8: 1 } });

		expect(actor.hpWrites).toEqual([13]);
	});

	it('gives nothing when no Hit Dice are spent', async () => {
		const actor = multiclassHero({ fieldRestBonuses: [song] });

		await fieldRest(actor, { selectedHitDice: {} });

		expect(actor.hpWrites).toEqual([]);
		expect(fieldRestCard().bonuses).toEqual([]);
	});

	it('gives only the bonuses that the window sent', async () => {
		const ward = { id: 'ward', label: 'Ward Song', source: 'Kiri', amount: 2 };
		const actor = multiclassHero({ fieldRestBonuses: [song, ward] });
		nextFaces = { 8: [5] };

		await fieldRest(actor, { selectedHitDice: { 8: 1 }, bonusIds: ['ward'] });

		// (5 + 2) + 2
		expect(actor.hpWrites).toEqual([19]);
		expect(fieldRestCard().bonuses).toEqual([{ label: 'Ward Song', source: 'Kiri', amount: 2 }]);
	});

	it('gives nothing for a bonus that the window did not show', async () => {
		const actor = multiclassHero({ fieldRestBonuses: [song] });
		nextFaces = { 8: [5] };

		await fieldRest(actor, { selectedHitDice: { 8: 1 }, bonusIds: [] });

		expect(actor.hpWrites).toEqual([17]);
		expect(fieldRestCard().bonuses).toEqual([]);
	});
});
