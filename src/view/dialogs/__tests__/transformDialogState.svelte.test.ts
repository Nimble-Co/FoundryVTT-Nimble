import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/transformation.js';
import { startTransformation } from '../../../utils/transformation/startTransformation.js';
import { createTransformDialogState } from '../transformDialogState.svelte.js';

type Props = ReturnType<Parameters<typeof createTransformDialogState>[0]>;

function hero(name = 'Tessa') {
	return Object.assign(standInCreature({ name }), {
		levels: { character: 5 },
		system: { attributes: { sizeCategory: 'medium' } },
	});
}

function owl(options: Parameters<typeof standInOwl>[0] = {}) {
	return Object.assign(standInOwl({ size: 'tiny', ...options }), {
		system: { attributes: { sizeCategory: 'tiny' }, details: { level: '1/4' } },
	});
}

function stateOf(actor: object = hero(), creature?: object) {
	const dialog = { submitActivation: vi.fn(), close: vi.fn(), setPosition: vi.fn() };
	const state = createTransformDialogState(() => ({ actor, creature, dialog }) as Props);
	return { state, dialog };
}

/** A drop of a document, as a browser gives it. */
function dropOf(type: string, uuid = 'Actor.Owl') {
	return {
		preventDefault: vi.fn(),
		stopPropagation: vi.fn(),
		dataTransfer: { getData: () => JSON.stringify({ type, uuid }) },
	} as unknown as DragEvent;
}

const warn = vi.fn();

beforeEach(() => {
	warn.mockReset();
	vi.stubGlobal('ui', { notifications: { warn } });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('the place of the Transform window', () => {
	it('moves the window back onto the screen after Advanced opens or closes', async () => {
		const { state, dialog } = stateOf(hero(), owl());

		state.toggleAdvanced();
		await tick();
		expect(dialog.setPosition).toHaveBeenCalledOnce();

		state.toggleAdvanced();
		await tick();
		expect(dialog.setPosition).toHaveBeenCalledTimes(2);
	});

	it('moves the window back onto the screen after a creature is dropped in it', async () => {
		vi.stubGlobal('fromUuid', async () => owl());
		const { state, dialog } = stateOf();

		await state.drop(dropOf('Actor'));
		await tick();

		expect(dialog.setPosition).toHaveBeenCalledOnce();
	});
});

describe('the Transform window', () => {
	it('opens empty, and cannot transform without a creature', () => {
		const { state, dialog } = stateOf();

		expect(state.title).toBe('Transform Tessa');
		expect(state.actor).toEqual({
			name: 'Tessa',
			img: 'portraits/tessa.webp',
			info: 'Level 5, Medium',
		});
		expect(state.creature).toBeNull();
		expect(state.disabledReason).toBe('First drag a creature into the box');

		state.transform();

		expect(dialog.submitActivation).not.toHaveBeenCalled();
	});

	it('opens with the creature that was dropped on the sheet', () => {
		const { state } = stateOf(hero(), owl());

		expect(state.creature).toEqual({
			name: 'Owl',
			img: 'portraits/owl.webp',
			info: 'Level 1/4, Tiny',
		});
		expect(state.disabledReason).toBe('');
	});

	it('takes a creature in its box, and takes it out again', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl()),
		);
		const { state } = stateOf();

		await state.drop(dropOf('Actor'));
		expect(state.creature?.name).toBe('Owl');

		state.clear();
		expect(state.creature).toBeNull();
	});

	it('takes no other document and no Party Inventory', async () => {
		const { state } = stateOf();

		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl()),
		);
		await state.drop(dropOf('Item'));
		expect(state.creature).toBeNull();
		expect(fromUuid).not.toHaveBeenCalled();

		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl({ type: 'partyInventory' })),
		);
		await state.drop(dropOf('Actor'));
		expect(state.creature).toBeNull();
		expect(warn).toHaveBeenCalledExactlyOnceWith('The Party Inventory is not a creature.');
	});

	it('keeps the creature it has when the dropped one cannot be found, and gives the reason', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => null),
		);
		const { state } = stateOf(hero(), owl());

		await state.drop(dropOf('Actor'));

		expect(state.creature?.name).toBe('Owl');
		expect(warn).toHaveBeenCalledExactlyOnceWith('The creature cannot be found.');
	});

	it('gives the creature and the default look', () => {
		const creature = owl();
		const { state, dialog } = stateOf(hero(), creature);

		state.transform();

		expect(dialog.submitActivation).toHaveBeenCalledExactlyOnceWith({
			creature,
			look: { name: 'own', art: 'form', vision: 'own', light: 'own' },
			numbers: {
				hp: 'keep',
				armor: 'keep',
				saves: 'keep',
				speeds: 'keep',
				size: 'form',
				defenses: 'keep',
			},
			hp: { max: 'creature', formula: '', endAtZero: true, extraDamage: false },
			keepAtEnd: { hp: true, tempHp: true, wounds: true, pools: true },
		});
	});

	it('gives the look that the player chose', () => {
		const { state, dialog } = stateOf(hero(), owl());

		for (const { part } of state.look) state.choose(part, part === 'art' ? 'own' : 'form');
		state.choose('name', 'both');
		state.transform();

		expect(dialog.submitActivation.mock.calls[0][0].look).toEqual({
			name: 'both',
			art: 'own',
			vision: 'form',
			light: 'form',
		});
	});

	it('names each choice with the names of the two creatures', () => {
		const { state } = stateOf(hero(), owl());

		const whose = [
			{ value: 'own', label: "Tessa's" },
			{ value: 'form', label: "Owl's" },
		];
		expect(state.look).toEqual([
			{
				part: 'name',
				label: 'Name',
				value: 'own',
				options: [
					{ value: 'own', label: 'Tessa' },
					{ value: 'form', label: 'Owl' },
					{ value: 'both', label: 'Tessa (Owl)' },
				],
			},
			{ part: 'art', label: 'Art and portrait', value: 'form', options: whose },
			{ part: 'vision', label: 'Vision', value: 'own', options: whose },
			{ part: 'light', label: 'Light', value: 'own', options: whose },
		]);
	});

	it('names the choices of the form before there is a creature', () => {
		const { state } = stateOf();

		expect(state.look[0].options.map(({ label }) => label)).toEqual([
			'Tessa',
			'Creature',
			'Tessa (Creature)',
		]);
	});

	it('changes nothing when it is cancelled', () => {
		const actor = hero();
		const { state, dialog } = stateOf(actor, owl());

		state.choose('name', 'form');
		state.cancel();

		expect(dialog.close).toHaveBeenCalledOnce();
		expect(dialog.submitActivation).not.toHaveBeenCalled();
		expect(actor.effects).toEqual([]);
	});

	it('shows the normal form of a creature that is itself transformed', async () => {
		const creature = owl();
		await startTransformation(creature, { creature: hero('Worg'), look: { name: 'form' } });
		creature.system.attributes.sizeCategory = creature.size();

		const { state } = stateOf(hero(), creature);

		expect(state.creature).toEqual({
			name: 'Owl',
			img: 'portraits/owl.webp',
			info: 'Level 1/4, Tiny',
		});
	});
});

const save = (mod: number, defaultRollMode = 0) => ({ mod, defaultRollMode });

/** A hero of level 5 with 25 of 35 HP, Leather and a Shield (5), Speed 7, and a resistance to fire. */
function tessa() {
	return Object.assign(standInCreature(), {
		type: 'character',
		levels: { character: 5 },
		getRollData: () => ({ level: 5 }),
		system: {
			attributes: {
				sizeCategory: 'medium',
				hp: { value: 25, max: 35, temp: 0 },
				armor: { value: 5, components: [] },
				movement: { walk: 7, fly: 0, swim: 0, climb: 0, burrow: 0 },
				damageResistances: ['fire'],
				damageImmunities: [],
				damageVulnerabilities: [],
			},
			savingThrows: {
				strength: save(0),
				dexterity: save(2),
				intelligence: save(0, -1),
				will: save(3),
			},
		},
	});
}

/** A Tiny owl with 8 HP and no armor: Walk 2, Fly 10, advantage on DEX saves, immune to poison. */
function numberedOwl(defenses = { immunities: ['poison'], vulnerabilities: ['cold'] }) {
	return owl({
		system: {
			attributes: {
				hp: { value: 8, max: 8, temp: 0 },
				armor: 'none',
				movement: { walk: 2, fly: 10, swim: 0, climb: 0, burrow: 0 },
				damageResistances: [],
				damageImmunities: defenses.immunities,
				damageVulnerabilities: defenses.vulnerabilities,
			},
			savingThrows: {
				strength: { bonus: 0 },
				dexterity: { bonus: 0, defaultRollMode: 1 },
				intelligence: { bonus: 1 },
				will: { bonus: 0, defaultRollMode: -1 },
			},
		},
	});
}

const resultOf = (state: ReturnType<typeof stateOf>['state']) =>
	Object.fromEntries(state.numbers.map(({ row, result }) => [row, result]));

const boxesOf = (state: ReturnType<typeof stateOf>['state']) =>
	Object.fromEntries(state.numbers.map(({ row, keep, higher }) => [row, [keep, higher]]));

describe('the Numbers of the Transform window', () => {
	it('keeps every number except the size, as Look only does, and shows each result', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		expect(state.numbers.map(({ label }) => label)).toEqual([
			'HP',
			'Armor',
			'Saves',
			'Speeds',
			'Size',
			'Resistances and immunities',
		]);
		expect(boxesOf(state)).toEqual({
			hp: [true, undefined],
			armor: [true, undefined],
			saves: [true, false],
			speeds: [true, false],
			size: [false, undefined],
			defenses: [true, undefined],
		});
		expect(resultOf(state)).toEqual({
			hp: '25 / 35',
			armor: '5',
			saves: 'STR +0, DEX +2, INT +0 with disadvantage, WIL +3',
			speeds: 'Walk 7',
			size: 'Tiny',
			defenses: 'Resist Fire',
		});
		expect(state.numbersHelp).toBe(
			'Select what to keep from your actor. The rest comes from the Owl.',
		);
		expect(state.resultHeading).toBe('As the Owl');
		expect(state.preset).toBe('lookOnly');
	});

	it('ticks only one box in a row, and shows the higher numbers with Use higher', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		state.tick('saves', 'higher', true);
		state.tick('speeds', 'higher', true);

		expect(boxesOf(state)).toMatchObject({ saves: [false, true], speeds: [false, true] });
		expect(resultOf(state)).toMatchObject({
			saves: 'STR +0, DEX +2 with advantage, INT +1, WIL +3',
			speeds: 'Walk 7, Fly 10',
		});
		expect(state.preset).toBe('custom');

		state.tick('saves', 'keep', true);

		expect(boxesOf(state).saves).toEqual([true, false]);
	});

	it("shows the creature's numbers when neither box is ticked", () => {
		const { state } = stateOf(tessa(), numberedOwl());

		for (const row of ['hp', 'armor', 'saves', 'speeds', 'defenses'] as const) {
			state.tick(row, 'keep', false);
		}

		expect(boxesOf(state)).toMatchObject({ armor: [false, undefined], saves: [false, false] });
		expect(resultOf(state)).toEqual({
			hp: '8 / 8',
			armor: 'None',
			saves: 'STR +0, DEX +0 with advantage, INT +1, WIL +0 with disadvantage',
			speeds: 'Walk 2, Fly 10',
			size: 'Tiny',
			defenses: 'Immune Poison; Vulnerable Cold',
		});
	});

	it('shows None for a creature with no resistances and immunities, and the own size when it is kept', () => {
		const { state } = stateOf(tessa(), numberedOwl({ immunities: [], vulnerabilities: [] }));

		state.tick('defenses', 'keep', false);
		state.tick('size', 'keep', true);

		expect(resultOf(state)).toMatchObject({ defenses: 'None', size: 'Medium' });
	});

	it('gives the numbers that the player chose', () => {
		const { state, dialog } = stateOf(tessa(), numberedOwl());

		state.tick('armor', 'keep', false);
		state.tick('speeds', 'higher', true);
		state.transform();

		expect(dialog.submitActivation.mock.calls[0][0].numbers).toEqual({
			hp: 'keep',
			armor: 'form',
			saves: 'keep',
			speeds: 'higher',
			size: 'form',
			defenses: 'keep',
		});
	});

	it('keeps the armor, saves and resistances of an actor that turns into a hero, and says why', () => {
		const ogre = Object.assign(standInCreature({ name: 'Ogre', type: 'npc' }), {
			system: {
				attributes: { sizeCategory: 'large', armor: 'heavy' },
				details: { level: '3' },
			},
		});
		const creature = Object.assign(
			standInCreature({
				system: { attributes: { armor: { value: 5 }, movement: { walk: 7 } } },
			}),
			{ levels: { character: 5 }, system: { attributes: { sizeCategory: 'medium' } } },
		);
		const { state, dialog } = stateOf(ogre, creature);
		state.tick('armor', 'keep', false);
		state.tick('speeds', 'keep', false);

		expect(
			state.numbers.filter(({ locked }) => locked).map(({ row, keep }) => [row, keep]),
		).toEqual([
			['hp', true],
			['armor', true],
			['saves', true],
			['defenses', true],
		]);
		expect(state.heroCreatureNote).toBe(
			'Tessa is a hero. A hero gives only its look, size and speeds.',
		);
		expect(resultOf(state)).toMatchObject({ armor: 'Heavy', speeds: 'Walk 7' });

		state.transform();

		expect(dialog.submitActivation.mock.calls[0][0].numbers).toMatchObject({
			armor: 'keep',
			saves: 'keep',
			defenses: 'keep',
		});
	});

	it('says nothing about a hero when the creature is a monster', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		expect(state.heroCreatureNote).toBe('');
		expect(state.numbers.some(({ locked }) => locked)).toBe(false);
	});
});

/** The settings of the HP part, as a player reads them. */
function hpPartOf(state: ReturnType<typeof stateOf>['state']) {
	const part = state.hpPart;
	if (!part) return null;
	return {
		heading: part.heading,
		max: [part.max.value, part.max.options.map(({ label }) => label)],
		custom: part.custom && [part.custom.formula, part.custom.hint],
		endAtZero: [part.endAtZero.on, part.endAtZero.hint],
		extraDamage: [part.extraDamage.on, part.extraDamage.disabled, part.extraDamage.label],
	};
}

describe('the HP of the Transform window', () => {
	it("keeps the actor's HP, and has no HP part until Keep is not ticked", () => {
		const { state } = stateOf(tessa(), numberedOwl());

		expect(state.hpPart).toBeNull();

		state.tick('hp', 'keep', false);

		expect(resultOf(state).hp).toBe('8 / 8');
		expect(hpPartOf(state)).toEqual({
			heading: 'HP as the Owl',
			max: ['creature', ["The Owl's (8)", 'Custom']],
			custom: null,
			endAtZero: [true, 'Tessa goes back to 25 / 35 HP.'],
			extraDamage: [false, false, 'Deal the extra damage to Tessa'],
		});
		expect(state.hpPart?.extraDamage.hint).toBe(
			'For example, if the Owl has 8 HP left, 14 damage deals 6 to Tessa.',
		);
	});

	it('says that the extra damage comes off when both switches are on, and allows it only at 0 HP', () => {
		const { state } = stateOf(tessa(), numberedOwl());
		state.tick('hp', 'keep', false);

		state.setExtraDamage(true);

		expect(hpPartOf(state)?.endAtZero).toEqual([
			true,
			'Tessa goes back to 25 / 35 HP, minus the extra damage.',
		]);

		state.setEndAtZero(false);

		expect(hpPartOf(state)?.extraDamage).toEqual([false, true, 'Deal the extra damage to Tessa']);
	});

	it('takes a custom number or formula, and cannot transform with no maximum', () => {
		const { state, dialog } = stateOf(tessa(), numberedOwl());
		state.tick('hp', 'keep', false);

		state.chooseMaxHp('custom');

		expect(hpPartOf(state)?.custom).toEqual(['', 'A number or a formula, such as 5 * @level.']);
		expect(resultOf(state).hp).toBe('');
		expect(state.disabledReason).toBe('Give the form a maximum HP of 1 or more.');

		state.setFormula('5 * @level');

		expect(hpPartOf(state)?.custom).toEqual([
			'5 * @level',
			'A number or a formula. This formula gives 25.',
		]);
		expect(resultOf(state).hp).toBe('25 / 25');
		expect(state.disabledReason).toBe('');

		state.setExtraDamage(true);
		state.transform();

		expect(dialog.submitActivation.mock.calls[0][0]).toMatchObject({
			numbers: { hp: 'form' },
			hp: { max: 'custom', formula: '5 * @level', endAtZero: true, extraDamage: true },
		});
	});

	it('gives no extra damage when the form does not end at 0 HP', () => {
		const { state, dialog } = stateOf(tessa(), numberedOwl());
		state.tick('hp', 'keep', false);
		state.setExtraDamage(true);
		state.setEndAtZero(false);

		state.transform();

		expect(dialog.submitActivation.mock.calls[0][0].hp).toMatchObject({
			endAtZero: false,
			extraDamage: false,
		});
	});
});

/** The boxes of the part "When the transformation ends", as label and tick. */
const atEndOf = (state: ReturnType<typeof stateOf>['state']) =>
	state.atEnd.boxes.map(({ label, kept }) => [label, kept]);

describe('what the Transform window keeps at the end', () => {
	it('keeps every current value by default, with HP when the actor keeps its HP', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		expect(state.atEnd.help).toBe(
			'Select which current values to keep. The rest go back to what they were before.',
		);
		expect(atEndOf(state)).toEqual([
			['HP', true],
			['Temp HP', true],
			['Wounds', true],
			['Dice pools, such as Fury Dice', true],
		]);
	});

	it('has no HP box when the form has its own HP, because that HP always comes back', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		state.tick('hp', 'keep', false);

		expect(state.atEnd.help).toBe(
			'Select which current values to keep. The rest go back to what they were before. Your own HP always comes back.',
		);
		expect(atEndOf(state).map(([label]) => label)).toEqual([
			'Temp HP',
			'Wounds',
			'Dice pools, such as Fury Dice',
		]);
	});

	it('has no Wounds and dice pools for a monster, which has neither', () => {
		const ogre = Object.assign(standInCreature({ name: 'Ogre', type: 'npc' }), {
			system: { attributes: { sizeCategory: 'large', armor: 'heavy' }, details: { level: '3' } },
		});
		const { state } = stateOf(ogre, numberedOwl());

		expect(atEndOf(state)).toEqual([
			['HP', true],
			['Temp HP', true],
		]);
	});

	it('gives the values that go back', () => {
		const { state, dialog } = stateOf(tessa(), numberedOwl());

		state.keepAtEnd('tempHp', false);
		state.keepAtEnd('pools', false);
		state.transform();

		expect(atEndOf(state)).toEqual([
			['HP', true],
			['Temp HP', false],
			['Wounds', true],
			['Dice pools, such as Fury Dice', false],
		]);
		expect(dialog.submitActivation.mock.calls[0][0].keepAtEnd).toEqual({
			hp: true,
			tempHp: false,
			wounds: true,
			pools: false,
		});
	});
});
