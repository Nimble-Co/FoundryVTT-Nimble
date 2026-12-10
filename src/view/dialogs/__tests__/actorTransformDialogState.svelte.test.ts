import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/actorTransformation.js';
import { ACTOR_TRANSFORM_PART_FLAG } from '../../../utils/actorTransformation/actorTransformPart.js';
import { startActorTransformation } from '../../../utils/actorTransformation/startActorTransformation.js';
import { createActorTransformDialogState } from '../actorTransformDialogState.svelte.js';

type Props = ReturnType<Parameters<typeof createActorTransformDialogState>[0]>;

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

/** The window, with Look only chosen as the tests of each part expect. `null` keeps the preset that it opens with. */
function stateOf(actor: object = hero(), creature?: object, preset: string | null = 'lookOnly') {
	const dialog = { submitActivation: vi.fn(), close: vi.fn() };
	const state = createActorTransformDialogState(() => ({ actor, creature, dialog }) as Props);
	if (preset) state.choosePreset(preset);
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

describe('the rows under Advanced in the Transform window', () => {
	it('has a row for each part of the settings once a creature is in the box', () => {
		const { state } = stateOf(tessa(), numberedOwl(), null);

		expect(state.advancedRows.map(({ part, summary }) => [part, summary])).toEqual([
			['numbers', 'Keep: HP, Armor, Resistances and immunities; Use higher: Saves, Speeds'],
			['keep', 'Unusable: None'],
			['abilities', 'Features, Actions'],
			['look', "Name: Tessa, Art and portrait: Owl's, Vision: Tessa's, Light: Tessa's"],
			['atEnd', 'All keep their current values.'],
		]);
	});

	it('has no rows before a creature is in the box', () => {
		const { state } = stateOf(tessa(), undefined, null);

		expect(state.advancedRows).toEqual([]);
	});

	it('opens one row at a time, and a second click closes it', () => {
		const { state } = stateOf(tessa(), numberedOwl(), null);
		expect(state.openRow).toBeNull();

		state.toggleRow('numbers');
		expect(state.openRow).toBe('numbers');

		state.toggleRow('look');
		expect(state.openRow).toBe('look');

		state.toggleRow('look');
		expect(state.openRow).toBeNull();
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
			keep: {
				groups: {
					classFeatures: true,
					spells: true,
					ancestry: true,
					boons: true,
					weapons: true,
					unarmedStrike: true,
					armor: true,
					otherItems: true,
					monsterAbilities: true,
				},
				items: {},
			},
			abilities: {
				features: false,
				actions: false,
				bloodied: false,
				lastStand: false,
				actionCost: 1,
			},
		});
	});

	it('gives the look that the player chose', () => {
		const { state, dialog } = stateOf(hero(), owl());

		for (const { part } of state.parts.look) state.choose(part, part === 'art' ? 'own' : 'form');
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
		expect(state.parts.look).toEqual([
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

		expect(state.parts.look[0].options.map(({ label }) => label)).toEqual([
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
		await startActorTransformation(creature, { creature: hero('Worg'), look: { name: 'form' } });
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
function numberedOwl(
	defenses = { immunities: ['poison'], vulnerabilities: ['cold'] },
	items: object[] = [],
) {
	return owl({
		items: items as never,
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
	Object.fromEntries(state.parts.numbers.map(({ row, result }) => [row, result]));

const boxesOf = (state: ReturnType<typeof stateOf>['state']) =>
	Object.fromEntries(state.parts.numbers.map(({ row, keep, higher }) => [row, [keep, higher]]));

describe('the Numbers of the Transform window', () => {
	it('keeps every number except the size, as Look only does, and shows each result', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		expect(state.parts.numbers.map(({ label }) => label)).toEqual([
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
		expect(state.parts.numbersHelp).toBe(
			'Select what to keep from your actor. The rest comes from the Owl.',
		);
		expect(state.parts.resultHeading).toBe('As the Owl');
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
			state.parts.numbers.filter(({ locked }) => locked).map(({ row, keep }) => [row, keep]),
		).toEqual([
			['hp', true],
			['armor', true],
			['saves', true],
			['defenses', true],
		]);
		expect(state.parts.heroCreatureNote).toBe(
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

		expect(state.parts.heroCreatureNote).toBe('');
		expect(state.parts.numbers.some(({ locked }) => locked)).toBe(false);
	});
});

/** The settings of the HP part, as a player reads them. */
function hpPartOf(state: ReturnType<typeof stateOf>['state']) {
	const part = state.parts.hpPart;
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

		expect(state.parts.hpPart).toBeNull();

		state.tick('hp', 'keep', false);

		expect(resultOf(state).hp).toBe('8 / 8');
		expect(hpPartOf(state)).toEqual({
			heading: 'HP as the Owl',
			max: ['creature', ["The Owl's (8)", 'Custom']],
			custom: null,
			endAtZero: [true, 'Tessa goes back to 25 / 35 HP.'],
			extraDamage: [false, false, 'Deal the extra damage to Tessa'],
		});
		expect(state.parts.hpPart?.extraDamage.hint).toBe(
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
	state.parts.atEnd.boxes.map(({ label, kept }) => [label, kept]);

describe('what the Transform window keeps at the end', () => {
	it('keeps every current value by default, with HP when the actor keeps its HP', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		expect(state.parts.atEnd.help).toBe(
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

		expect(state.parts.atEnd.help).toBe(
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

/** A hero with one item of each kind, and a part of an old Form. */
async function heroWithItems(extra: object[] = []) {
	const tessa = hero();
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Mage', type: 'class', system: {} },
		{ name: 'Elementalist', type: 'subclass', system: {} },
		{ name: 'Fire Blast', type: 'feature', system: { featureType: 'class' } },
		{ name: 'Heat Lash', type: 'spell', system: {} },
		{ name: 'Elf', type: 'ancestry', system: {} },
		{ name: 'Lithe', type: 'feature', system: { featureType: 'ancestry' } },
		{ name: 'Sage', type: 'background', system: {} },
		{ name: 'Tough', type: 'boon', system: {} },
		{ name: 'Dagger', type: 'object', system: { objectType: 'weapon' } },
		{ name: 'Leather', type: 'object', system: { objectType: 'armor' } },
		{ name: 'Buckler', type: 'object', system: { objectType: 'shield' } },
		{ name: 'Rope', type: 'object', system: { objectType: 'misc' } },
		{ name: 'Potion', type: 'object', system: { objectType: 'consumable' } },
		{
			name: 'Bite',
			type: 'monsterFeature',
			flags: { [SYSTEM_ID]: { [ACTOR_TRANSFORM_PART_FLAG]: 'oldForm' } },
		},
		...extra,
	]);
	return tessa;
}

const idOf = (actor: Awaited<ReturnType<typeof heroWithItems>>, name: string) =>
	actor.items.find((item) => item.name === name)!.id;

describe('the features, spells and items that the Transform window keeps', () => {
	type State = ReturnType<typeof stateOf>['state'];

	const groupsOf = (state: State) =>
		state.parts.keep.groups.map(({ label, count, kept, mixed }) => [label, count, kept, mixed]);

	it('lists the groups of a hero with the number of items, all kept', async () => {
		const { state } = stateOf(await heroWithItems(), owl());

		expect(state.parts.keep.help).toBe(
			'Select what to keep from your actor. The rest is unusable while transformed. The numbers you keep do not change.',
		);
		expect(groupsOf(state)).toEqual([
			['Class features', 1, true, false],
			['Spells', 1, true, false],
			['Ancestry and background', 3, true, false],
			['Boons', 1, true, false],
			['Weapons', 1, true, false],
			['Unarmed Strike', null, true, false],
			['Armor and shields', 2, true, false],
			['Other items', 2, true, false],
		]);
	});

	it('adds the monster abilities of a hero that has some', async () => {
		const tessa = await heroWithItems([{ name: 'Claws', type: 'monsterFeature', system: {} }]);
		const { state } = stateOf(tessa, owl());

		expect(state.parts.keep.groups.at(-1)).toMatchObject({ label: 'Monster abilities', count: 1 });
	});

	it("lists a monster's abilities first, then only the groups that it has items in", async () => {
		const ogre = Object.assign(standInCreature({ name: 'Ogre', type: 'npc' }), {
			system: { attributes: { sizeCategory: 'large' }, details: { level: '3' } },
		});
		await ogre.createEmbeddedDocuments('Item', [
			{ name: 'Club Smash', type: 'monsterFeature', system: {} },
			{ name: 'Club', type: 'object', system: { objectType: 'weapon' } },
		]);
		const { state } = stateOf(ogre, owl());

		expect(groupsOf(state)).toEqual([
			['Monster abilities', 1, true, false],
			['Weapons', 1, true, false],
		]);
	});

	it('opens a group to list its items, and closes it again', async () => {
		const { state } = stateOf(await heroWithItems(), owl());

		state.toggleGroup('ancestry');
		const ancestry = state.parts.keep.groups.find(({ group }) => group === 'ancestry')!;

		expect(ancestry.open).toBe(true);
		expect(ancestry.items.map(({ name, kept }) => [name, kept])).toEqual([
			['Elf', true],
			['Lithe', true],
			['Sage', true],
		]);

		state.toggleGroup('ancestry');
		expect(state.parts.keep.groups.find(({ group }) => group === 'ancestry')!.open).toBe(false);
	});

	it('is Look only while it keeps every group and item, and Custom with one Unusable', async () => {
		const tessa = await heroWithItems();
		const { state } = stateOf(tessa, owl());

		state.keepItem('ancestry', idOf(tessa, 'Lithe'), false);
		expect(state.preset).toBe('custom');

		state.keepItem('ancestry', idOf(tessa, 'Lithe'), true);
		expect(state.preset).toBe('lookOnly');

		state.keepGroup('unarmedStrike', false);
		expect(state.preset).toBe('custom');
	});

	it('sets the group when single ticks make all its items the same', async () => {
		const tessa = await heroWithItems();
		const { state, dialog } = stateOf(tessa, owl());

		state.keepGroup('ancestry', false);
		for (const name of ['Elf', 'Lithe', 'Sage'])
			state.keepItem('ancestry', idOf(tessa, name), true);
		state.transform();

		const { keep } = dialog.submitActivation.mock.calls[0][0];
		expect(keep.groups.ancestry).toBe(true);
		expect(keep.items).toEqual({});
	});

	it('shows a group with single ticks as mixed, and its box sets all items again', async () => {
		const tessa = await heroWithItems();
		const { state } = stateOf(tessa, owl());
		const ancestry = () => state.parts.keep.groups.find(({ group }) => group === 'ancestry')!;

		state.keepGroup('ancestry', false);
		state.keepItem('ancestry', idOf(tessa, 'Lithe'), true);

		expect(ancestry()).toMatchObject({ kept: false, mixed: true });
		expect(ancestry().items.map(({ kept }) => kept)).toEqual([false, true, false]);

		state.keepGroup('ancestry', true);

		expect(ancestry()).toMatchObject({ kept: true, mixed: false });
		expect(ancestry().items.map(({ kept }) => kept)).toEqual([true, true, true]);
	});

	it('gives the groups and the single ticks that the player chose', async () => {
		const tessa = await heroWithItems();
		const { state, dialog } = stateOf(tessa, owl());

		state.keepGroup('spells', false);
		state.keepGroup('unarmedStrike', false);
		state.keepItem('armor', idOf(tessa, 'Leather'), false);
		state.keepItem('ancestry', idOf(tessa, 'Lithe'), true);
		state.transform();

		const { keep } = dialog.submitActivation.mock.calls[0][0];
		expect(keep.groups).toMatchObject({ spells: false, unarmedStrike: false, armor: true });
		expect(keep.items).toEqual({ [idOf(tessa, 'Leather')]: false });
	});
});

/** The part with the creature's abilities, as a player reads it. */
function abilitiesOf(state: ReturnType<typeof stateOf>['state']) {
	const part = state.parts.abilities;
	if (!part) return null;
	return {
		heading: part.heading,
		boxes: part.boxes.map(({ kind, label, on }) => [kind, label, on]),
		actionCost: part.actionCost && [
			part.actionCost.label,
			part.actionCost.hint,
			part.actionCost.value,
			part.actionCost.disabled,
		],
	};
}

describe("the creature's abilities in the Transform window", () => {
	it('gives no abilities in Look only, and has a box for each kind and the action cost', () => {
		const { state } = stateOf(tessa(), numberedOwl());

		expect(abilitiesOf(state)).toEqual({
			heading: 'From the Owl',
			boxes: [
				['features', 'Features', false],
				['actions', 'Actions', false],
				['bloodied', 'Bloodied', false],
				['lastStand', 'Last Stand', false],
			],
			actionCost: [
				'Action cost for a hero',
				'Only if the ability has no cost of its own.',
				1,
				true,
			],
		});
		expect(state.preset).toBe('lookOnly');
	});

	it('is Custom with a ticked kind, and gives the kinds and the cost that the player chose', () => {
		const { state, dialog } = stateOf(tessa(), numberedOwl());

		state.tickAbility('features', true);
		state.tickAbility('actions', true);
		state.setActionCost(2);
		state.transform();

		expect(state.preset).toBe('custom');
		expect(abilitiesOf(state)?.actionCost?.slice(2)).toEqual([2, false]);
		expect(dialog.submitActivation.mock.calls[0][0].abilities).toEqual({
			features: true,
			actions: true,
			bloodied: false,
			lastStand: false,
			actionCost: 2,
		});
	});

	it('takes a whole cost of 0 or more', () => {
		const { state } = stateOf(tessa(), numberedOwl());
		state.tickAbility('actions', true);

		state.setActionCost(-1);
		expect(abilitiesOf(state)?.actionCost?.[2]).toBe(0);

		state.setActionCost(2.7);
		expect(abilitiesOf(state)?.actionCost?.[2]).toBe(2);
	});

	it('has no action cost for a monster, which spends no actions on them', () => {
		const ogre = Object.assign(standInCreature({ name: 'Ogre', type: 'npc' }), {
			system: { attributes: { sizeCategory: 'large', armor: 'heavy' }, details: { level: '3' } },
		});
		const { state } = stateOf(ogre, numberedOwl());

		expect(abilitiesOf(state)?.actionCost).toBeNull();
	});

	it('has no abilities part when the creature is a hero, which gives none', () => {
		const { state } = stateOf(tessa(), owl());

		expect(state.parts.abilities).toBeNull();
		expect(state.parts.heroCreatureNote).toBe(
			'Owl is a hero. A hero gives only its look, size and speeds.',
		);
	});
});

/** The owl, with a feature, an attack sequence with an action, and a Bloodied ability. */
function owlWithAbilities() {
	const ability = (_id: string, name: string, subtype: string, parentItemId = '') => ({
		_id,
		name,
		type: 'monsterFeature',
		system: { subtype, parentItemId },
	});
	return numberedOwl(undefined, [
		ability('keen', 'Keen Sight', 'feature'),
		ability('sequence', 'After each turn, choose 1:', 'attackSequence'),
		ability('talons', 'Talons', 'action', 'sequence'),
		ability('frenzy', 'Frenzy', 'bloodied'),
	]);
}

const presetsOf = (state: ReturnType<typeof stateOf>['state']) =>
	state.presets.map(({ id, name, checked }) => [id, name, checked]);

const summaryOf = (state: ReturnType<typeof stateOf>['state']) => {
	const { hp, armor, speeds, size, abilities, unusable } = state.result;
	return {
		HP: hp ? `${hp.value} / ${hp.max}` : '',
		Armor: armor,
		Speeds: speeds.map(({ label, value }) => `${label} ${value}`).join(', '),
		Size: size,
		Abilities: abilities,
		Unusable: unusable,
	};
};

const savesOf = (state: ReturnType<typeof stateOf>['state']) =>
	state.result.saves.map(({ label, mod, rollMode }) => [label, mod, rollMode]);

describe('the presets of the Transform window', () => {
	it('opens with Keep HP and armor, and a text under each preset', () => {
		const { state } = stateOf(tessa(), numberedOwl(), null);

		expect(
			state.presets.map(({ id, name, description, checked }) => [id, name, description, checked]),
		).toEqual([
			['lookOnly', 'Look only', 'The art, portrait and size change.', false],
			[
				'extraAbilities',
				'Extra abilities',
				"Keep everything from your actor. Adds the creature's abilities, and uses its saves and speeds if they are higher.",
				false,
			],
			[
				'keepHpAndArmor',
				'Keep HP and armor',
				"Use the creature's abilities, and the higher saves and speeds. Your features, spells and items are unusable.",
				true,
			],
			[
				'fullCreature',
				'Full creature',
				"Use the creature's HP, armor, saves, speeds and abilities. Your features, spells and items are unusable.",
				false,
			],
		]);
		expect(state.preset).toBe('keepHpAndArmor');
	});

	it('gives the settings of each preset', async () => {
		const tessa = await heroWithItems();
		const { state, dialog } = stateOf(tessa, owlWithAbilities(), null);
		const submitted = (id: string) => {
			state.choosePreset(id);
			state.transform();
			const { numbers, keep, abilities, hp } = dialog.submitActivation.mock.lastCall![0];
			return { numbers, groups: Object.values(keep.groups), items: keep.items, abilities, hp };
		};
		const keepAll = Array(9).fill(true);
		const keepNone = Array(9).fill(false);
		const kinds = {
			features: true,
			actions: true,
			bloodied: false,
			lastStand: false,
			actionCost: 1,
		};

		expect(submitted('lookOnly')).toMatchObject({
			numbers: {
				hp: 'keep',
				armor: 'keep',
				saves: 'keep',
				speeds: 'keep',
				size: 'form',
				defenses: 'keep',
			},
			groups: keepAll,
			abilities: { ...kinds, features: false, actions: false },
		});
		expect(submitted('extraAbilities')).toMatchObject({
			numbers: {
				hp: 'keep',
				armor: 'keep',
				saves: 'higher',
				speeds: 'higher',
				size: 'form',
				defenses: 'keep',
			},
			groups: keepAll,
			abilities: kinds,
		});
		expect(submitted('keepHpAndArmor')).toMatchObject({
			numbers: {
				hp: 'keep',
				armor: 'keep',
				saves: 'higher',
				speeds: 'higher',
				size: 'form',
				defenses: 'keep',
			},
			groups: keepNone,
			items: {},
			abilities: kinds,
		});
		expect(submitted('fullCreature')).toMatchObject({
			numbers: {
				hp: 'form',
				armor: 'form',
				saves: 'form',
				speeds: 'form',
				size: 'form',
				defenses: 'form',
			},
			groups: keepNone,
			abilities: kinds,
			hp: { max: 'creature', endAtZero: true, extraDamage: false },
		});
	});

	it('is Custom after a change in Advanced, and a preset sets every box again', async () => {
		const tessa = await heroWithItems();
		const { state } = stateOf(tessa, owlWithAbilities(), null);

		state.keepItem('spells', idOf(tessa, 'Heat Lash'), true);

		expect(state.preset).toBe('custom');
		expect(presetsOf(state).at(-1)).toEqual(['custom', 'Custom', true]);

		state.choosePreset('keepHpAndArmor');

		expect(state.preset).toBe('keepHpAndArmor');
		expect(presetsOf(state).map(([id]) => id)).not.toContain('custom');
	});

	it('sums up the result as the Form will have it', async () => {
		const hero = Object.assign(await heroWithItems(), { system: tessa().system });
		const { state } = stateOf(hero, owlWithAbilities(), null);

		expect(state.result.heading).toBe('Tessa as the Owl');
		expect(state.result.img).toBe('portraits/owl.webp');
		expect(savesOf(state)).toEqual([
			['STR', '+0', 0],
			['DEX', '+2', 1],
			['INT', '+1', 0],
			['WIL', '+3', 0],
		]);
		expect(summaryOf(state)).toEqual({
			HP: '25 / 35',
			Armor: '5',
			Speeds: 'Walk 7, Fly 10',
			Size: 'Tiny',
			Abilities: 'Keen Sight, Talons',
			Unusable: '11 items',
		});

		state.choosePreset('lookOnly');

		expect(summaryOf(state)).toMatchObject({
			Speeds: 'Walk 7',
			Abilities: 'None',
			Unusable: 'None',
		});

		state.keepItem('spells', idOf(hero, 'Heat Lash'), false);
		state.tickAbility('bloodied', true);

		expect(summaryOf(state)).toMatchObject({ Abilities: 'Frenzy', Unusable: '1 item' });
	});

	it('names each ability without the full stop that the book prints after it', () => {
		const action = (_id: string, name: string) => ({
			_id,
			name,
			type: 'monsterFeature',
			system: { subtype: 'action', parentItemId: '' },
		});
		const gnoll = numberedOwl(undefined, [
			action('ravage', 'Ravage (2×).'),
			action('shoot', 'Shoot.'),
		]);
		const { state } = stateOf(tessa(), gnoll, null);
		state.choosePreset('fullCreature');

		expect(summaryOf(state)).toMatchObject({ Abilities: 'Ravage (2×), Shoot' });
	});

	it('shows the actor as it is before a creature is in its box', () => {
		const { state } = stateOf(tessa(), undefined, null);

		expect(state.result.heading).toBe('Tessa');
		expect(state.result.img).toBeNull();
		expect(savesOf(state)).toEqual([
			['STR', '+0', 0],
			['DEX', '+2', 0],
			['INT', '+0', -1],
			['WIL', '+3', 0],
		]);
		expect(summaryOf(state)).toEqual({
			HP: '25 / 35',
			Armor: '5',
			Speeds: 'Walk 7',
			Size: 'Medium',
			Abilities: null,
			Unusable: 'None',
		});
	});

	it('gives no abilities and locks the rows that a hero as the creature cannot give', () => {
		const { state } = stateOf(tessa(), owl(), null);
		state.choosePreset('fullCreature');

		expect(summaryOf(state)).toMatchObject({ Armor: '5', Abilities: 'None' });
		expect(state.parts.heroCreatureNote).not.toBe('');
		expect(state.preset).toBe('fullCreature');
	});
});

/** A world setting that the tests can read and write. */
function worldPresets(isGM: boolean, presets: object[] = []) {
	const store = { value: presets };
	const real = { settings: game.settings, user: game.user };
	Object.assign(game, {
		settings: {
			get: vi.fn(() => store.value),
			set: vi.fn(async (_scope: string, _key: string, value: object[]) => {
				store.value = value;
			}),
		},
		user: { ...game.user, isGM },
	});
	return {
		store,
		restore: () => Object.assign(game, real),
	};
}

const dialogs = () =>
	foundry.applications.api.DialogV2 as unknown as {
		input?: ReturnType<typeof vi.fn>;
		confirm?: ReturnType<typeof vi.fn>;
	};

const savedPreset = (id: string, name: string, saves: string) => ({
	id,
	name,
	settings: { numbers: { saves } },
});

describe('the presets that a GM saves for the world', () => {
	let world: ReturnType<typeof worldPresets>;

	afterEach(() => {
		world?.restore();
		delete dialogs().input;
		delete dialogs().confirm;
	});

	it('lets only a GM save a preset, and every user choose a saved one', () => {
		world = worldPresets(false, [savedPreset('swift', 'Swift', 'form')]);
		const { state, dialog } = stateOf(tessa(), numberedOwl(), null);

		expect(state.canSavePreset).toBe(false);
		expect(state.presets.at(-1)).toMatchObject({
			id: 'swift',
			name: 'Swift',
			checked: false,
			deletable: false,
		});

		state.choosePreset('swift');
		state.transform();

		expect(state.preset).toBe('swift');
		expect(dialog.submitActivation.mock.lastCall![0].numbers.saves).toBe('form');
	});

	it('saves the settings under a name, and shows the saved preset as chosen', async () => {
		world = worldPresets(true);
		dialogs().input = vi.fn(async () => ({ name: ' Swift ' }));
		const { state } = stateOf(tessa(), numberedOwl(), null);
		state.tick('saves', 'keep', false);

		expect(state.canSavePreset).toBe(true);
		await state.savePreset();

		expect(world.store.value).toEqual([
			{
				id: expect.any(String),
				name: 'Swift',
				settings: expect.objectContaining({ numbers: expect.objectContaining({ saves: 'form' }) }),
			},
		]);
		expect(state.presets.at(-1)).toMatchObject({ name: 'Swift', checked: true, deletable: true });
		expect(state.preset).not.toBe('custom');
	});

	it('asks before it replaces a saved preset with the same name', async () => {
		world = worldPresets(true, [savedPreset('swift', 'Swift', 'form')]);
		dialogs().input = vi.fn(async () => ({ name: 'swift' }));
		dialogs().confirm = vi.fn(async () => false);
		const { state } = stateOf(tessa(), numberedOwl(), null);

		await state.savePreset();

		expect(dialogs().confirm).toHaveBeenCalledWith(
			expect.objectContaining({
				content:
					'<p>A preset with the name &quot;Swift&quot; is saved for this world. Replace it with these settings?</p>',
			}),
		);
		expect(world.store.value).toEqual([savedPreset('swift', 'Swift', 'form')]);

		dialogs().confirm = vi.fn(async () => true);
		await state.savePreset();

		expect(world.store.value).toEqual([
			{
				id: 'swift',
				name: 'swift',
				settings: expect.objectContaining({
					numbers: expect.objectContaining({ saves: 'higher' }),
				}),
			},
		]);
	});

	it('never replaces a preset that comes with the system', async () => {
		world = worldPresets(true);
		dialogs().input = vi.fn(async () => ({ name: 'full creature' }));
		const { state } = stateOf(tessa(), numberedOwl(), null);

		await state.savePreset();

		expect(world.store.value).toEqual([]);
		expect(warn).toHaveBeenCalledWith(
			'"full creature" is the name of a preset that comes with Nimble. Choose another name.',
		);
	});

	it('lets a GM delete a saved preset after a question', async () => {
		world = worldPresets(true, [savedPreset('swift', 'Swift', 'form')]);
		dialogs().confirm = vi.fn(async () => true);
		const { state } = stateOf(tessa(), numberedOwl(), null);

		await state.deletePreset('swift');

		expect(world.store.value).toEqual([]);
		expect(state.presets.map(({ id }) => id)).not.toContain('swift');
	});

	it('does not change a Form that is on when its preset changes later', async () => {
		world = worldPresets(true, [savedPreset('swift', 'Swift', 'form')]);
		dialogs().confirm = vi.fn(async () => true);
		const { state, dialog } = stateOf(tessa(), numberedOwl(), null);
		state.choosePreset('swift');
		state.transform();
		const given = structuredClone(dialog.submitActivation.mock.lastCall![0].numbers);

		await state.deletePreset('swift');

		expect(dialog.submitActivation.mock.lastCall![0].numbers).toEqual(given);
		expect(given.saves).toBe('form');
	});
});
