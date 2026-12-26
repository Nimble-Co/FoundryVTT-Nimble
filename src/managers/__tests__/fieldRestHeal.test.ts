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
	wounds?: number;
	rules?: unknown[];
}

/** A Fighter 3 (d8) / Mage 2 (d6) hero. */
function multiclassHero(options: HeroOptions = {}) {
	const hpWrites: number[] = [];
	const updates: Record<string, unknown>[] = [];
	const system = {
		abilities: { strength: { mod: options.strength ?? 2 } },
		attributes: {
			hp: { value: options.hp ?? 10, max: options.maxHp ?? 40, temp: 0 },
			wounds: { value: options.wounds ?? 0 },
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
		rules: options.rules ?? [],
		hpWrites,
		updates,
		HitDiceManager: undefined as unknown as HitDiceManager,
		async update(changes: Record<string, unknown>) {
			updates.push(changes);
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

describe('Wounds choice', () => {
	const tenacity = {
		type: 'hitDiceHealWounds',
		label: 'Mountainous Tenacity',
		hpPerWound: 10,
		appliesTo: () => true,
	};
	const song = { id: 'song', label: 'Song of Rest', source: 'Lia', amount: 3 };
	const wait = vi.fn();

	interface Button {
		action: string;
		label: string;
		default?: boolean;
		callback: () => number;
	}

	interface WindowOptions {
		content: string;
		buttons: Button[];
		render: (event: Event, dialog: { element: HTMLElement }) => void;
	}

	function windowOptions() {
		expect(wait).toHaveBeenCalledOnce();
		return wait.mock.calls[0][0] as WindowOptions;
	}

	/** The window as DialogV2 draws it: the content, then a button with a span for each choice. */
	function drawWindow({ content, buttons, render }: WindowOptions) {
		const element = document.createElement('div');
		element.innerHTML = `${content}<footer>${buttons
			.map((button) => `<button data-action="${button.action}"><span></span></button>`)
			.join('')}</footer>`;
		for (const button of buttons) {
			const span = element.querySelector(`[data-action="${button.action}"] span`) as HTMLElement;
			span.innerText = button.label;
		}
		render(new Event('render'), { element });
		const step = (name: string) =>
			element.querySelector(`[data-step="${name}"]`) as HTMLButtonElement;
		return {
			count: () => element.querySelector('output')?.value,
			heal: () => (element.querySelector('[data-action="wounds"] span') as HTMLElement).innerHTML,
			step,
			click: (name: string) => step(name).click(),
		};
	}

	beforeEach(() => {
		wait.mockReset();
		vi.stubGlobal('foundry', {
			...foundry,
			applications: {
				...foundry.applications,
				api: { ...foundry.applications.api, DialogV2: { wait } },
			},
		});
	});

	it('heals the chosen Wounds and the HP that is left, in one change', async () => {
		const actor = multiclassHero({ wounds: 3, rules: [tenacity] });
		nextFaces = { 8: [6, 5, 6] };
		wait.mockResolvedValue(2);

		await fieldRest(actor, { selectedHitDice: { 8: 3 } });

		// (6 + 2) + (5 + 2) + (6 + 2) = 23: 2 Wounds and 3 HP
		expect(actor.system.attributes.wounds.value).toBe(1);
		expect(actor.hpWrites).toEqual([13]);
		expect(actor.updates).toContainEqual({
			'system.attributes.hp.value': 13,
			'system.attributes.wounds.value': 1,
		});
		const card = fieldRestCard();
		expect(card.woundsHealed).toBe(2);
		expect(card.totalHealing).toBe(23);
	});

	it('offers a Wounds count that starts at the most the HP and the Wounds allow, then No Wounds', async () => {
		const actor = multiclassHero({ wounds: 2, rules: [tenacity], fieldRestBonuses: [song] });
		nextFaces = { 8: [8, 8, 7] };
		wait.mockResolvedValue(0);

		await fieldRest(actor, { selectedHitDice: { 8: 3 } });

		// 10 + 10 + 9 + 3 = 32 HP: 3 Wounds, but the hero has 2
		const { content, buttons } = windowOptions();
		expect(buttons.map((button) => button.action)).toEqual(['wounds', 'none']);
		expect(buttons.map((button) => button.label)).toEqual([
			'Heal 2 Wounds\nand 12 HP',
			'No Wounds, heal 32 HP',
		]);
		expect(buttons.find((button) => button.default)?.action).toBe('none');
		expect(content).toContain('3d8 + 6, Song of Rest +3');
		expect(content).toContain('You have 2 Wounds');
		expect(content).toContain('up to 2');
	});

	it('the stepper sets the count that the Heal button names and gives', async () => {
		const actor = multiclassHero({ wounds: 5, rules: [tenacity], fieldRestBonuses: [song] });
		nextFaces = { 8: [8, 8, 7] };
		wait.mockResolvedValue(0);

		await fieldRest(actor, { selectedHitDice: { 8: 3 } });

		// 32 HP: 3 Wounds at most
		const options = windowOptions();
		const heal = options.buttons[0];
		const window = drawWindow(options);
		expect(window.count()).toBe('3');
		expect(window.step('up').disabled).toBe(true);
		expect(window.step('max').disabled).toBe(true);

		window.click('down');
		window.click('down');
		expect(window.count()).toBe('1');
		expect(window.heal()).toBe('Heal 1 Wound<br>and 22 HP');
		expect(window.step('down').disabled).toBe(true);
		expect(heal.callback()).toBe(1);

		window.click('up');
		expect(window.heal()).toBe('Heal 2 Wounds<br>and 12 HP');
		window.click('max');
		expect(window.count()).toBe('3');
		expect(window.heal()).toBe('Heal 3 Wounds<br>and 2 HP');
		expect(heal.callback()).toBe(3);
		expect(options.buttons[1].callback()).toBe(0);
	});

	it('shows maximized dice by their values', async () => {
		const actor = multiclassHero({ wounds: 2, rules: [tenacity] });
		wait.mockResolvedValue(0);

		await fieldRest(actor, { makeCamp: true, selectedHitDice: { 8: 2, 6: 1 } });

		expect(windowOptions().content).toContain('(16 + 6 + 6)');
	});

	it('names a choice with no HP left by its Wounds only', async () => {
		const actor = multiclassHero({ strength: 0, wounds: 2, rules: [tenacity] });
		nextFaces = { 8: [6, 4] };
		wait.mockResolvedValue(0);

		await fieldRest(actor, { selectedHitDice: { 8: 2 } });

		expect(windowOptions().buttons[0].label).toBe('Heal 1 Wound');
	});

	it('No Wounds heals all the HP', async () => {
		const actor = multiclassHero({ wounds: 3, rules: [tenacity] });
		nextFaces = { 8: [6, 5] };
		wait.mockResolvedValue(0);

		await fieldRest(actor, { selectedHitDice: { 8: 2 } });

		expect(actor.hpWrites).toEqual([25]);
		expect(actor.system.attributes.wounds.value).toBe(3);
		expect(fieldRestCard().woundsHealed).toBe(0);
	});

	it('a closed window gives the same result as No Wounds', async () => {
		const actor = multiclassHero({ wounds: 3, rules: [tenacity] });
		nextFaces = { 8: [6, 5] };
		wait.mockResolvedValue(null);

		await fieldRest(actor, { selectedHitDice: { 8: 2 } });

		expect(actor.hpWrites).toEqual([25]);
		expect(actor.system.attributes.wounds.value).toBe(3);
	});

	it('the Song of Rest HP counts toward a Wound', async () => {
		const actor = multiclassHero({ wounds: 1, rules: [tenacity], fieldRestBonuses: [song] });
		nextFaces = { 8: [5] };
		wait.mockResolvedValue(1);

		await fieldRest(actor, { selectedHitDice: { 8: 1 } });

		// (5 + 2) + 3 = 10
		expect(actor.system.attributes.wounds.value).toBe(0);
		expect(actor.hpWrites).toEqual([]);
		expect(fieldRestCard().woundsHealed).toBe(1);
	});

	it('opens no window when the heal is under 10 HP', async () => {
		const actor = multiclassHero({ wounds: 3, rules: [tenacity] });
		nextFaces = { 8: [7] };

		await fieldRest(actor, { selectedHitDice: { 8: 1 } });

		expect(wait).not.toHaveBeenCalled();
		expect(actor.hpWrites).toEqual([19]);
	});

	it('opens no window for a hero with no Wounds', async () => {
		const actor = multiclassHero({ rules: [tenacity] });
		nextFaces = { 8: [8, 8] };

		await fieldRest(actor, { selectedHitDice: { 8: 2 } });

		expect(wait).not.toHaveBeenCalled();
		expect(actor.hpWrites).toEqual([30]);
	});

	it('opens no window for a hero with no such rule', async () => {
		const actor = multiclassHero({ wounds: 3 });
		nextFaces = { 8: [8, 8] };

		await fieldRest(actor, { selectedHitDice: { 8: 2 } });

		expect(wait).not.toHaveBeenCalled();
	});

	describe('the HP and the Wounds change while the window is open', () => {
		// As Foundry does after an update, the change gives the hero new attribute objects.
		function setWounds(actor: Hero, value: number) {
			actor.system.attributes.wounds = { value };
		}

		it('damage taken stays: the heal goes on the HP at the click', async () => {
			const actor = multiclassHero({ hp: 20, wounds: 3, rules: [tenacity] });
			wait.mockImplementation(async () => {
				actor.system.attributes.hp.value = 5;
				return 1;
			});

			await fieldRest(actor, { makeCamp: true, selectedHitDice: { 8: 2 } });

			// (8 + 2) + (8 + 2) = 20: 1 Wound and 10 HP on the 5 HP at the click
			expect(actor.system.attributes.hp.value).toBe(15);
			expect(actor.system.attributes.wounds.value).toBe(2);
		});

		it('a Wound gained stays', async () => {
			const actor = multiclassHero({ wounds: 2, rules: [tenacity] });
			wait.mockImplementation(async () => {
				setWounds(actor, 3);
				return 1;
			});

			await fieldRest(actor, { makeCamp: true, selectedHitDice: { 8: 2 } });

			expect(actor.system.attributes.wounds.value).toBe(2);
		});

		it('with fewer Wounds than the count, heals the Wounds the hero has and gives the HP of the rest', async () => {
			const actor = multiclassHero({ hp: 5, wounds: 3, rules: [tenacity] });
			wait.mockImplementation(async () => {
				setWounds(actor, 1);
				return 3;
			});

			await fieldRest(actor, { makeCamp: true, selectedHitDice: { 8: 3 } });

			// (8 + 2) x 3 = 30: 1 Wound and 20 HP
			expect(actor.system.attributes.wounds.value).toBe(0);
			expect(actor.system.attributes.hp.value).toBe(25);
			expect(fieldRestCard().woundsHealed).toBe(1);
		});

		it('the Roll card number is the HP the hero got at the click', async () => {
			const actor = multiclassHero({ hp: 20, wounds: 3, rules: [tenacity] });
			wait.mockImplementation(async () => {
				actor.system.attributes.hp.value = 5;
				return 0;
			});

			const heal = await healWithHitDice(actor as never, {
				spent: { 8: 2 },
				rolls: [{ total: 17 }],
				applyToHP: true,
				modifier: 4,
			});

			expect(actor.system.attributes.hp.value).toBe(22);
			expect(heal.healed).toBe(17);
			expect(heal.woundsHealed).toBe(0);
		});

		it('the Roll card number counts only the HP the hero got, after a Wounds choice', async () => {
			const actor = multiclassHero({ hp: 20, wounds: 3, rules: [tenacity] });
			wait.mockImplementation(async () => {
				actor.system.attributes.hp.value = 5;
				return 1;
			});

			const heal = await healWithHitDice(actor as never, {
				spent: { 8: 2 },
				rolls: [{ total: 17 }],
				applyToHP: true,
				modifier: 4,
			});

			expect(actor.system.attributes.hp.value).toBe(12);
			expect(heal.healed).toBe(7);
			expect(heal.woundsHealed).toBe(1);
		});
	});
});
