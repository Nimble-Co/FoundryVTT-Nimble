import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	type ItemActorTransformation,
	SHIPPED_ACTOR_TRANSFORM_PRESETS,
} from '../../../../models/activeEffect/nimbleEffectChoices.js';
import {
	type ActorTransformTabEffect,
	createEffectActorTransformTabState,
} from '../effectActorTransformTabState.svelte.ts';

type TabState = ReturnType<typeof createEffectActorTransformTabState>;

/** Sets a dotted path as `Document#update` does. */
function setPath(target: Record<string, unknown>, path: string, value: unknown) {
	const keys = path.split('.');
	const last = keys.pop() as string;
	let at = target;
	for (const key of keys) at = at[key] as Record<string, unknown>;
	at[last] = value;
}

/** An effect on an item that saves each update in its data. */
function effectOf(transformation: ItemActorTransformation | null = null) {
	const effect = $state({
		parent: { documentName: 'Item' },
		system: { transformation, form: null } as Record<string, unknown>,
	});
	const update = vi.fn(async (data: Record<string, unknown>) => {
		for (const [path, value] of Object.entries(data)) {
			setPath(effect as unknown as Record<string, unknown>, path, structuredClone(value));
		}
	});
	const document: ActorTransformTabEffect = {
		parent: effect.parent,
		get reactive() {
			return effect;
		},
		update,
	};
	return { document, update, data: effect };
}

let cleanup: (() => void) | null = null;

function tabOf(transformation: ItemActorTransformation | null = null, editable = true) {
	const { document, update, data } = effectOf(transformation);
	let state!: TabState;
	cleanup = $effect.root(() => {
		state = createEffectActorTransformTabState(
			() => document,
			() => editable,
		);
	});
	return { state, update, data };
}

/** A transformation as the switch writes it. */
function transformation(): ItemActorTransformation {
	return structuredClone({
		...SHIPPED_ACTOR_TRANSFORM_PRESETS.keepHpAndArmor,
		creatureChoice: 'one',
		creature: null,
		creatures: [],
		none: { img: null, size: 'medium' },
		always: [],
		never: [],
		moreAbilities: [],
		endable: true,
		keepTempHpOnChange: false,
		features: { from: 'none', group: '', items: [], count: 1 },
	}) as ItemActorTransformation;
}

/** A drop of a document, as a browser gives it. */
function dropOf(type: string, uuid = 'Item.Torch') {
	return {
		preventDefault: vi.fn(),
		stopPropagation: vi.fn(),
		dataTransfer: { getData: () => JSON.stringify({ type, uuid }) },
	} as unknown as DragEvent;
}

function itemNamed(name: string, identifier: string) {
	return {
		uuid: `Item.${name}`,
		name,
		img: `icons/${identifier}.webp`,
		system: { identifier },
		toObject: () => ({
			_id: 'abc',
			_stats: { createdTime: 1 },
			folder: 'f1',
			sort: 100,
			ownership: { default: 0 },
			name,
			type: 'feature',
			img: `icons/${identifier}.webp`,
			system: { identifier },
		}),
	};
}

const warn = vi.fn();

beforeEach(() => {
	warn.mockReset();
	vi.stubGlobal('ui', { notifications: { warn } });
});

afterEach(() => {
	cleanup?.();
	cleanup = null;
	vi.unstubAllGlobals();
});

describe('the Form tab', () => {
	it('is off for an effect that is not a transformation', () => {
		const { state } = tabOf();

		expect(state.on).toBe(false);
		expect(state.parts).toBeNull();
	});

	it('writes the settings of the first preset, with no creature, when the switch goes on', async () => {
		const { state, update } = tabOf();

		state.setOn(true);

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation': {
				...SHIPPED_ACTOR_TRANSFORM_PRESETS.keepHpAndArmor,
				creatureChoice: 'one',
				creature: null,
				creatures: [],
				none: { img: null, size: 'medium' },
				always: [],
				never: [],
				moreAbilities: [],
				endable: true,
				keepTempHpOnChange: false,
				features: { from: 'none', group: '', items: [], count: 1 },
			},
		});
		await Promise.resolve();
		flushSync();
		expect(state.on).toBe(true);
		expect(state.preset).toBe('keepHpAndArmor');
		expect(state.presetName).toBe('Keep HP and armor');
	});

	it('writes null when the switch goes off', () => {
		const { state, update } = tabOf(transformation());

		state.setOn(false);

		expect(update).toHaveBeenCalledExactlyOnceWith({ 'system.transformation': null });
	});

	it('writes all the settings of the preset that the author chooses', () => {
		const { state, update } = tabOf(transformation());

		state.choosePreset('fullCreature');

		const full = SHIPPED_ACTOR_TRANSFORM_PRESETS.fullCreature;
		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.look': full.look,
			'system.transformation.numbers': full.numbers,
			'system.transformation.hp': full.hp,
			'system.transformation.keepAtEnd': full.keepAtEnd,
			'system.transformation.keep': full.keep,
			'system.transformation.abilities': full.abilities,
		});
	});

	it('shows Custom after a change that agrees with no preset', async () => {
		const { state } = tabOf(transformation());
		expect(state.presets.map(({ id }) => id)).not.toContain('custom');

		state.controls.keepGroup('spells', true);
		await Promise.resolve();
		flushSync();

		expect(state.preset).toBe('custom');
		expect(state.presets.at(-1)).toMatchObject({ id: 'custom', name: 'Custom', checked: true });
	});

	it('lists the presets that a GM saved for the world, with no delete', () => {
		const real = game.settings;
		Object.assign(game, {
			settings: {
				get: () => [{ id: 'p1', name: 'Wild', settings: SHIPPED_ACTOR_TRANSFORM_PRESETS.lookOnly }],
			},
		});
		const { state } = tabOf(transformation());
		Object.assign(game, { settings: real });

		expect(state.presets.find(({ id }) => id === 'p1')).toEqual({
			id: 'p1',
			name: 'Wild',
			description: 'Saved for this world.',
			checked: false,
			deletable: false,
		});
		expect(state.presets.some(({ deletable }) => deletable)).toBe(false);
	});

	it('says "the actor" in the preset texts and the help texts', () => {
		const { state } = tabOf(transformation());

		expect(state.presets.find(({ id }) => id === 'keepHpAndArmor')?.description).toBe(
			"Use the creature's abilities, and the higher saves and speeds. The actor's features, spells and items are unusable.",
		);
		expect(state.parts?.numbersHelp).toBe(
			'Select what to keep from the actor. The rest comes from the creature.',
		);
		expect(state.parts?.keep.help).toBe(
			'Select what to keep from the actor. The rest is unusable while transformed. The numbers you keep do not change.',
		);
		expect(state.parts?.abilities).toMatchObject({
			heading: 'Abilities from the creature',
			help: 'Select what to add.',
		});
		expect(JSON.stringify([state.presets, state.parts])).not.toMatch(/\byour\b/i);
	});

	it('says "the actor" in the HP part and at the end, with no numbers of an actor', () => {
		const full = structuredClone(SHIPPED_ACTOR_TRANSFORM_PRESETS.fullCreature);
		const stored: ItemActorTransformation = {
			...transformation(),
			...full,
			hp: { ...full.hp, extraDamage: true },
		};
		const { state } = tabOf(stored);

		expect(state.parts?.hpPart).toMatchObject({
			heading: 'HP as the creature',
			max: { options: [{ label: "The creature's" }, { label: 'Custom' }] },
			endAtZero: { hint: 'The actor goes back to its own HP, minus the extra damage.' },
			extraDamage: {
				label: 'Deal the extra damage to the actor',
				hint: "The damage above the creature's HP goes on to the actor.",
			},
		});
		expect(state.parts?.atEnd.help).toBe(
			"Select which current values to keep. The rest go back to what they were before. The actor's own HP always comes back.",
		);
		expect(JSON.stringify(state.parts)).not.toMatch(/\byour\b/i);
	});

	it('shows the hero groups with no item count, and no result', () => {
		const { state } = tabOf(transformation());

		expect(state.parts?.keep.groups.map(({ group }) => group)).not.toContain('monsterAbilities');
		expect(state.parts?.keep.groups.every(({ count }) => count === null)).toBe(true);
		expect(state.parts?.numbers.every(({ result }) => result === '')).toBe(true);
		expect(state.parts?.look[0].options.map(({ label }) => label)).toEqual([
			"Actor's",
			"Creature's",
			'Both',
		]);
		expect(state.parts?.abilities?.actionCost).not.toBeNull();
	});

	it('saves each setting on its own path', () => {
		const { state, update } = tabOf(transformation());

		state.controls.tick('saves', 'keep', true);
		state.controls.choose('art', 'own');
		state.controls.setActionCost(2.7);

		expect(update.mock.calls.map(([data]) => data)).toEqual([
			{ 'system.transformation.numbers.saves': 'keep' },
			{ 'system.transformation.look.art': 'own' },
			{ 'system.transformation.abilities.actionCost': 2 },
		]);
	});

	it('writes endable false when Add End transformation goes off', () => {
		const { state, update } = tabOf(transformation());

		state.setEndable(false);

		expect(update).toHaveBeenCalledExactlyOnceWith({ 'system.transformation.endable': false });
	});

	it('shows temp HP kept on a change of form as off, and writes the switch', () => {
		const { state, update } = tabOf(transformation());
		expect(state.keepTempHpOnChange).toBe(false);

		state.setKeepTempHpOnChange(true);

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.keepTempHpOnChange': true,
		});
	});

	it('changes nothing for a user who cannot edit the effect', () => {
		const { state, update } = tabOf(transformation(), false);

		state.setOn(false);
		state.choosePreset('lookOnly');
		state.controls.keepGroup('spells', true);

		expect(update).not.toHaveBeenCalled();
	});
});

describe('the creature of the Form tab', () => {
	const owl = {
		uuid: 'Actor.Owl',
		type: 'npc',
		name: 'Owl',
		img: 'portraits/owl.webp',
		system: { attributes: { sizeCategory: 'tiny' }, details: { level: '1/4' } },
	};

	it('stores the dropped creature, and shows its level and size', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl),
		);
		const { state, update } = tabOf(transformation());

		await state.dropCreature(dropOf('Actor', 'Actor.Owl'));

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.creature': {
				uuid: 'Actor.Owl',
				name: 'Owl',
				img: 'portraits/owl.webp',
			},
		});
		flushSync();
		await vi.waitFor(() => expect(state.creature?.info).toBe('Level 1/4, Tiny'));
		expect(state.creature).toMatchObject({ name: 'Owl', missing: false });
	});

	it('refuses the Party Inventory as the creature', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => ({ ...owl, type: 'partyInventory' })),
		);
		const { state, update } = tabOf(transformation());

		await state.dropCreature(dropOf('Actor', 'Actor.Party'));

		expect(update).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledExactlyOnceWith('The Party Inventory is not a creature.');
	});

	it('says so when the stored creature cannot be found', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => null),
		);
		const stored = transformation();
		stored.creature = { uuid: 'Actor.Gone', name: 'Owl', img: null };
		const { state } = tabOf(stored);

		flushSync();
		await vi.waitFor(() => expect(state.creature?.missing).toBe(true));
		expect(state.creature?.name).toBe('Owl');
	});

	it('takes the creature out with the remove button', () => {
		const stored = transformation();
		stored.creature = { uuid: 'Actor.Owl', name: 'Owl', img: null };
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => owl),
		);
		const { state, update } = tabOf(stored);

		state.clearCreature();

		expect(update).toHaveBeenCalledExactlyOnceWith({ 'system.transformation.creature': null });
	});
});

describe('Always keep, Never keep and More abilities', () => {
	it('takes an item out of Never keep when it is dropped in Always keep', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => itemNamed('Torch', 'torch')),
		);
		const stored = transformation();
		stored.never = [{ identifier: 'torch', name: 'Torch', img: null, uuid: 'Item.Old' }];
		const { state, update } = tabOf(stored);

		await state.dropKept('always', dropOf('Item'));

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.always': [
				{ identifier: 'torch', name: 'Torch', img: 'icons/torch.webp', uuid: 'Item.Torch' },
			],
			'system.transformation.never': [],
		});
	});

	it('refuses an item with no identifier', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => itemNamed('Odd Rock', '')),
		);
		const { state, update } = tabOf(transformation());

		await state.dropKept('never', dropOf('Item'));

		expect(update).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			'Odd Rock has no identifier, so the transformation cannot find it on the actor.',
		);
	});

	it('stores the data of a More abilities item without its id, stats, folder, sort and ownership', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => itemNamed('Talons', 'talons')),
		);
		const { state, update } = tabOf(transformation());

		await state.dropMoreAbility(dropOf('Item'));

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.moreAbilities': [
				{
					name: 'Talons',
					type: 'feature',
					img: 'icons/talons.webp',
					system: { identifier: 'talons' },
				},
			],
		});
		flushSync();
		expect(state.moreAbilities).toEqual([{ name: 'Talons', img: 'icons/talons.webp' }]);
	});

	it('takes no actor in an item list', async () => {
		vi.stubGlobal('fromUuid', vi.fn());
		const { state, update } = tabOf(transformation());

		await state.dropKept('always', dropOf('Actor'));
		await state.dropMoreAbility(dropOf('Actor'));

		expect(fromUuid).not.toHaveBeenCalled();
		expect(update).not.toHaveBeenCalled();
	});
});

describe('which creature, on the Form tab', () => {
	const creature = (name: string, type = 'npc') => ({
		uuid: `Actor.${name}`,
		type,
		name,
		img: `portraits/${name}.webp`,
		system: { attributes: { sizeCategory: 'tiny' }, details: { level: '1/4' } },
	});
	const row = (name: string) => ({ uuid: `Actor.${name}`, name, img: `portraits/${name}.webp` });
	const listOf = (...names: string[]) => {
		const stored = transformation();
		stored.creatureChoice = 'list';
		stored.creatures = names.map(row);
		return stored;
	};
	/** A folder of the sidebar or of a compendium, with its subfolders. */
	const folderOf = (contents: object[], subfolders: object[] = [], type = 'Actor') => ({
		type,
		contents,
		getSubfolders: () => subfolders,
	});

	it('saves the choice of Always the same, The player chooses or None', () => {
		const { state, update } = tabOf(transformation());

		expect(state.choice.options.map(({ label }) => label)).toEqual([
			'Always the same',
			'The player chooses',
			'None',
		]);
		state.choice.choose('list');

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.creatureChoice': 'list',
		});
	});

	it('adds a dropped creature to the list once', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => creature('Owl')),
		);
		const { state, data } = tabOf(listOf('Rat'));

		await state.choice.dropOnList(dropOf('Actor', 'Actor.Owl'));
		await state.choice.dropOnList(dropOf('Actor', 'Actor.Owl'));

		expect((data.system.transformation as ItemActorTransformation).creatures).toEqual([
			row('Rat'),
			row('Owl'),
		]);
	});

	it('adds the creatures of a dropped folder and its subfolders, but not the Party Inventory', async () => {
		const sub = folderOf([creature('Rat'), creature('Bat')]);
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => folderOf([creature('Owl'), creature('Party', 'partyInventory')], [sub])),
		);
		const { state, data } = tabOf(listOf('Rat'));

		await state.choice.dropOnList(dropOf('Folder', 'Folder.beasts'));

		expect((data.system.transformation as ItemActorTransformation).creatures).toEqual([
			row('Rat'),
			row('Owl'),
			row('Bat'),
		]);
	});

	it('refuses the Party Inventory in the list', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => creature('Party', 'partyInventory')),
		);
		const { state, update } = tabOf(listOf());

		await state.choice.dropOnList(dropOf('Actor', 'Actor.Party'));

		expect(update).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledExactlyOnceWith('The Party Inventory is not a creature.');
	});

	it('shows the level and size of each row, and says when a creature cannot be found', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => (uuid === 'Actor.Owl' ? creature('Owl') : null)),
		);
		const { state } = tabOf(listOf('Owl', 'Gone'));

		flushSync();
		await vi.waitFor(() =>
			expect(state.choice.list).toEqual([
				{ ...row('Owl'), info: 'Level 1/4, Tiny' },
				{ ...row('Gone'), info: 'This creature cannot be found.' },
			]),
		);
	});

	it('takes a row out with its remove button', () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async () => null),
		);
		const { state, update } = tabOf(listOf('Owl', 'Rat'));

		state.choice.remove('Actor.Owl');

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.creatures': [row('Rat')],
		});
	});

	it('saves the image and the size of a Form with no creature', () => {
		const { state, update } = tabOf({ ...transformation(), creatureChoice: 'none' });
		class Picker {
			constructor(private readonly options: { callback(path: string): void }) {}
			async browse() {
				this.options.callback('art/beast.webp');
			}
		}
		vi.stubGlobal('foundry', {
			...foundry,
			applications: {
				...foundry.applications,
				apps: { ...foundry.applications?.apps, FilePicker: { implementation: Picker } },
			},
		});

		state.choice.setNoneSize('large');
		state.choice.pickNoneImage();

		expect(update.mock.calls).toEqual([
			[{ 'system.transformation.none.size': 'large' }],
			[{ 'system.transformation.none.img': 'art/beast.webp' }],
		]);
		expect(state.choice.sizes.map(({ value }) => value)).toEqual([
			'tiny',
			'small',
			'medium',
			'large',
			'huge',
			'gargantuan',
		]);
	});
});

describe('Features to choose, on the Form tab', () => {
	const withFeatures = (features: object) => {
		const stored = transformation();
		Object.assign(stored.features, features);
		return stored;
	};
	const featuresOf = (data: { system: Record<string, unknown> }) =>
		(data.system.transformation as ItemActorTransformation).features;

	it('is None at first, with the agreed help text and nothing to fill in', () => {
		const { state } = tabOf(transformation());

		expect(state.features.value).toBe('none');
		expect(state.features.help).toBe(
			'Optional. Extra features that work only in this form. The player chooses them each time they transform. To keep what the actor already has, use Features, spells and items under Advanced.',
		);
		expect(state.features.options.map(({ label }) => label)).toEqual([
			'None',
			'A feature group',
			'A list',
		]);
		expect(state.features.hint).toBe('Nothing extra to choose.');
	});

	it('saves the choice of A feature group or A list, and says what each one means', async () => {
		const { state, update } = tabOf(transformation());

		state.features.choose('group');
		await Promise.resolve();
		flushSync();

		expect(update).toHaveBeenCalledExactlyOnceWith({
			'system.transformation.features.from': 'group',
		});
		expect(state.features.hint).toBe(
			'All features of this group that the actor has. A form that goes on other creatures gives none of them.',
		);
	});

	it('writes the whole part for an effect from before Features to choose', () => {
		const old = transformation() as Partial<ItemActorTransformation>;
		delete old.features;
		const { state, data } = tabOf(old as ItemActorTransformation);

		expect(state.features.value).toBe('none');
		state.features.choose('list');

		expect(featuresOf(data)).toEqual({ from: 'list', group: '', items: [], count: 1 });
	});

	it('saves the feature group, and How many as a whole number of 0 or more', () => {
		const { state, data } = tabOf(withFeatures({ from: 'group' }));

		state.features.setGroup(' chimeric-boon ');
		state.features.setCount(2.7);
		expect(featuresOf(data)).toMatchObject({ group: 'chimeric-boon', count: 2 });
		state.features.setCount(-1);
		expect(featuresOf(data).count).toBe(0);
	});

	it('adds a dropped item to the list once, also one that no actor has, and takes a row out', async () => {
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => ({ ...itemNamed('Thick Hide', 'thick-hide'), uuid })),
		);
		const { state, data } = tabOf(withFeatures({ from: 'list' }));

		await state.features.dropOnList(dropOf('Item', 'Item.hide'));
		await state.features.dropOnList(dropOf('Item', 'Item.hide'));
		await state.features.dropOnList(dropOf('Item', 'Item.nose'));
		const row = (uuid: string) => ({ uuid, name: 'Thick Hide', img: 'icons/thick-hide.webp' });
		expect(featuresOf(data).items).toEqual([row('Item.hide'), row('Item.nose')]);
		await Promise.resolve();
		flushSync();
		expect(state.features.list.map(({ key }) => key)).toEqual(['Item.hide', 'Item.nose']);

		state.features.remove('Item.hide');

		expect(featuresOf(data).items).toEqual([row('Item.nose')]);
	});
});
