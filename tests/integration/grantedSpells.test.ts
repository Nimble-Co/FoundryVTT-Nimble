/**
 * Live tests for a Granted Spell from an item: a Grant Spells rule with a named spell on an object
 * gives the hero a spell row while the object is on the hero and its rules are on.
 *
 * Each action under test is a click on the hero sheet a player uses (the EQUIP tag, the trash
 * button, the Give to menu, the Transform window) or a drop on a sheet. Document calls set up the
 * hero and read the results only.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildCharacter } from './builders/buildCharacter.ts';
import { createViewedTestScene, purgeTestDocuments, settle, waitFor } from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Granted Spells';
const HERO_ART = 'icons/svg/cowled.svg';
const WOLF_ART = 'icons/svg/pawprint.svg';

interface TestItem {
	id: string;
	uuid: string;
	name: string;
	type: string;
	flags: { nimble?: { grantedSpell?: { item: string; rule: string } } };
	system: { equipped?: boolean };
	_stats: { compendiumSource?: string | null };
}

interface TestSheet {
	rendered: boolean;
	element: HTMLElement;
	render(options: object): Promise<unknown>;
	close(): Promise<unknown>;
}

interface TestActor {
	id: string;
	uuid: string;
	name: string;
	sheet: TestSheet;
	items: { get(id: string): TestItem | undefined; contents: TestItem[] };
	effects: Iterable<{ id: string; active: boolean; system: { form?: object | null } }>;
	createEmbeddedDocuments(type: 'Item', data: object[]): Promise<TestItem[]>;
	update(changes: Record<string, unknown>): Promise<unknown>;
	delete(): Promise<unknown>;
}

const t = (key: string, data?: Record<string, string>) =>
	data ? game.i18n.format(key, data) : game.i18n.localize(key);

let lightUuid = '';
let flyUuid = '';

/** A Grant Spells rule with one named spell. */
const grantRule = (uuid: string) => ({
	type: 'grantSpells',
	id: 'grantLight',
	label: 'Light',
	mode: 'auto',
	uuids: [uuid],
	schools: [],
	tiers: [0],
	predicate: {},
	priority: 1,
	disabled: false,
});

const objectData = (name: string, objectType: string, system: object = {}) => ({
	name: `${TEST_PREFIX} ${name}`,
	type: 'object',
	system: {
		objectType,
		objectSizeType: 'slots',
		slotsRequired: 1,
		rules: [grantRule(lightUuid)],
		...system,
	},
});

const grantedSpells = (actor: TestActor, sourceId?: string) =>
	actor.items.contents.filter(
		(item) =>
			item.type === 'spell' &&
			!!item.flags.nimble?.grantedSpell &&
			(!sourceId || item.flags.nimble.grantedSpell.item === sourceId),
	);

const ownLights = (actor: TestActor) =>
	actor.items.contents.filter(
		(item) => item.type === 'spell' && item.name === 'Light' && !item.flags.nimble?.grantedSpell,
	);

const rowOf = (sheet: HTMLElement, id: string) =>
	sheet.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`);

const buttonNamed = (root: ParentNode, name: string) =>
	[...root.querySelectorAll<HTMLButtonElement>('button')].find(
		(button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name,
	);

async function openSheet(actor: TestActor): Promise<HTMLElement> {
	await actor.sheet.render({ force: true, position: { width: 720, height: 850 } });
	await waitFor(() => actor.sheet.rendered && !!actor.sheet.element, 'the hero sheet');
	await settle(400);
	return actor.sheet.element;
}

async function openTab(sheet: HTMLElement, key: string): Promise<void> {
	const name = t(`NIMBLE.actorSheet.hero.tabs.${key}`);
	const tab = [...sheet.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((each) =>
		(each.getAttribute('aria-label') || each.textContent || '').trim().startsWith(name),
	);
	if (!tab) throw new Error(`no ${name} tab`);
	tab.click();
	await waitFor(
		() =>
			(
				sheet.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('aria-label') ??
				sheet.querySelector('[role="tab"][aria-selected="true"]')?.textContent ??
				''
			)
				.trim()
				.startsWith(name),
		`the ${name} tab`,
	);
	await settle(200);
}

/** Clicks the EQUIP tag of the object on the Inventory tab and waits for the new state. */
async function clickEquip(actor: TestActor, item: TestItem): Promise<void> {
	const sheet = await openSheet(actor);
	await openTab(sheet, 'inventory');
	const was = actor.items.get(item.id)!.system.equipped === true;
	rowOf(sheet, item.id)!.querySelector<HTMLButtonElement>('button[aria-pressed]')!.click();
	await waitFor(
		() => actor.items.get(item.id)?.system.equipped === !was,
		`${item.name} to be ${was ? 'unequipped' : 'equipped'}`,
	);
	await settle(300);
}

/** In edit mode: the trash button of the row, then Delete. */
async function deleteRow(actor: TestActor, item: TestItem, tab: string): Promise<void> {
	const sheet = await openSheet(actor);
	await openTab(sheet, tab);
	buttonNamed(sheet, t('NIMBLE.actorSheet.hero.rail.edit'))!.click();
	await settle(300);
	buttonNamed(
		rowOf(sheet, item.id)!,
		t('NIMBLE.actorSheet.shared.deleteName', { name: item.name }),
	)!.click();
	await settle(200);
	buttonNamed(rowOf(sheet, item.id)!, t('NIMBLE.actorSheet.shared.delete'))!.click();
	await waitFor(() => !actor.items.get(item.id), `${item.name} to leave the sheet`);
	buttonNamed(sheet, t('NIMBLE.actorSheet.hero.rail.edit'))!.click();
	await settle(300);
}

function dropOn(target: Element, data: object): void {
	const dataTransfer = new DataTransfer();
	dataTransfer.setData('text/plain', JSON.stringify(data));
	for (const type of ['dragenter', 'dragover', 'drop']) {
		target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
	}
}

async function makeHero(name: string, ownership?: object): Promise<TestActor> {
	return (await Actor.create({
		name: `${TEST_PREFIX} ${name}`,
		type: 'character',
		img: HERO_ART,
		...(ownership ? { ownership } : {}),
	} as never)) as unknown as TestActor;
}

describe('a Granted Spell from an item', () => {
	let hero: TestActor;
	let ally: TestActor;
	let player: User | undefined;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		for (const user of game.users.filter((each) => each.name.startsWith(TEST_PREFIX))) {
			await user.delete();
		}
		const pack = game.packs.get(`${game.system.id}.nimble-spells`)!;
		const index = await pack.getIndex();
		const light = index.contents.find((entry) => entry.name === 'Light')!;
		lightUuid = `Compendium.${pack.collection}.Item.${light._id}`;
		const fly = index.contents.find((entry) => entry.name === 'Fly')!;
		flyUuid = `Compendium.${pack.collection}.Item.${fly._id}`;
		// The Give to menu lists the heroes that a player holds.
		player = (await User.create({ name: `${TEST_PREFIX} Player`, role: 1 } as never)) as
			| User
			| undefined;
		hero = await makeHero('Hero');
		ally = await makeHero('Ally', { default: 0, [player!.id!]: 3 });
	}, 60_000);

	afterAll(async () => {
		await hero?.sheet.close();
		await ally?.sheet.close();
		await purgeTestDocuments(TEST_PREFIX);
		await player?.delete();
	});

	describe('a shield gives its spell while it is equipped', () => {
		let shield: TestItem;

		beforeAll(async () => {
			[shield] = await hero.createEmbeddedDocuments('Item', [
				objectData('Shield of Light', 'shield', { equipped: false }),
			]);
			await settle(500);
		});

		test('an unequipped shield gives nothing', () => {
			expect(grantedSpells(hero)).toEqual([]);
		});

		test('the EQUIP tag adds the Light row, and the row names the shield', async () => {
			await clickEquip(hero, shield);
			await waitFor(() => grantedSpells(hero, shield.id).length === 1, 'the Granted Spell');
			const [spell] = grantedSpells(hero, shield.id);
			expect(spell!.name).toBe('Light');
			expect(spell!.flags.nimble!.grantedSpell).toEqual({ item: shield.id, rule: 'grantLight' });
			expect(spell!._stats.compendiumSource).toBe(lightUuid);

			const sheet = await openSheet(hero);
			await openTab(sheet, 'spells');
			await waitFor(() => !!rowOf(sheet, spell!.id), 'the Light row');
			expect(rowOf(sheet, spell!.id)!.textContent).toContain(
				t('NIMBLE.actorSheet.shared.grantedBy', { source: shield.name }),
			);
		}, 30_000);

		test('unequip removes the row, and equip adds it again', async () => {
			await clickEquip(hero, shield);
			await waitFor(() => grantedSpells(hero, shield.id).length === 0, 'the row to go');
			const sheet = await openSheet(hero);
			await openTab(sheet, 'spells');
			expect(sheet.textContent).not.toContain(
				t('NIMBLE.actorSheet.shared.grantedBy', { source: shield.name }),
			);

			await clickEquip(hero, shield);
			await waitFor(() => grantedSpells(hero, shield.id).length === 1, 'the row to come back');
		}, 30_000);

		test('a Granted Spell deleted by hand stays deleted until the grant starts again', async () => {
			const [spell] = grantedSpells(hero, shield.id);
			await deleteRow(hero, spell!, 'spells');
			await hero.update({ 'system.attributes.hp.value': 5 });
			await settle(800);
			expect(grantedSpells(hero, shield.id)).toEqual([]);

			await clickEquip(hero, shield);
			await clickEquip(hero, shield);
			await waitFor(() => grantedSpells(hero, shield.id).length === 1, 'the grant to start again');
		}, 30_000);

		test('a Granted Spell dragged to another hero is a plain spell there', async () => {
			const [spell] = grantedSpells(hero, shield.id);
			const sheet = await openSheet(ally);
			dropOn(sheet.querySelector('.window-content') ?? sheet, { type: 'Item', uuid: spell!.uuid });
			const chooser = () =>
				[...foundry.applications.instances.values()].find((app) =>
					String((app as { title?: string }).title ?? '').startsWith(`${ally.name}: `),
				) as unknown as TestSheet | undefined;
			await waitFor(
				() => !!chooser()?.element?.querySelector('footer button'),
				'the Add Light window',
			);
			chooser()!.element.querySelector<HTMLButtonElement>('footer button')!.click();
			await waitFor(() => ownLights(ally).length === 1, 'the Light copy on the ally');
			expect(grantedSpells(ally)).toEqual([]);
			await ally.sheet.close();
			const [copy] = ownLights(ally);
			await (ally as unknown as Actor).deleteEmbeddedDocuments('Item', [copy!.id]);
		}, 30_000);

		test('while a transformation makes the shield Unusable its spell is gone, and it comes back at the end', async () => {
			await createViewedTestScene(`${TEST_PREFIX} Scene`);
			const wolf = (await Actor.create({
				name: `${TEST_PREFIX} Wolf`,
				type: 'npc',
				img: WOLF_ART,
				prototypeToken: { texture: { src: WOLF_ART } },
			} as never)) as unknown as TestActor;
			const formOn = () => [...hero.effects].some(({ system }) => !!system.form);

			const sheet = await openSheet(hero);
			const dialog = () =>
				[...foundry.applications.instances.values()].find(
					(app) => app.constructor.name === 'ChoiceDialog',
				) as unknown as TestSheet | undefined;
			dropOn(sheet.querySelector('.window-content') ?? sheet, { type: 'Actor', uuid: wolf.uuid });
			await waitFor(() => !!dialog()?.element?.querySelector('button'), 'the Transform window');
			const window = dialog()!.element;
			// This preset makes the hero's features, spells and items Unusable.
			const preset = t('NIMBLE.transformation.presets.keepHpAndArmor.name');
			const presetRow = [...window.querySelectorAll('label')].find(
				(row) => row.querySelector('b')?.textContent?.trim() === preset,
			)!;
			presetRow.querySelector<HTMLInputElement>('input')!.click();
			await waitFor(() => presetRow.querySelector<HTMLInputElement>('input')!.checked, preset);
			buttonNamed(window, t('NIMBLE.transformation.transform'))!.click();
			await waitFor(formOn, 'the transformation');
			await waitFor(() => grantedSpells(hero, shield.id).length === 0, 'the Light row to go');

			const opened = await openSheet(hero);
			const end = t('NIMBLE.transformation.end');
			await waitFor(() => opened.textContent!.includes(end), end);
			buttonNamed(opened, end)!.click();
			await waitFor(() => !formOn(), 'the end of the transformation');
			await waitFor(
				() => grantedSpells(hero, shield.id).length === 1,
				'the Light row to come back',
			);
		}, 60_000);

		test('an edit of the rule in the Rules Builder swaps Light for Fly at once', async () => {
			const item = hero.items.get(shield.id) as unknown as Item & { sheet: TestSheet };
			await item.sheet.render({ force: true });
			await waitFor(() => !!item.sheet.rendered && !!item.sheet.element, 'the shield sheet');
			const rulesTab = 'Rules';
			const tab = [
				...item.sheet.element.querySelectorAll<HTMLElement>('[data-tab], [role="tab"], a, button'),
			].find(
				(each) =>
					(
						each.getAttribute('aria-label') ??
						each.dataset.tooltip ??
						each.textContent ??
						''
					).trim() === rulesTab,
			);
			if (!tab) throw new Error(`no ${rulesTab} tab on the shield sheet`);
			tab.click();
			const open = t('NIMBLE.rulesBuilder.openRulesBuilder');
			await waitFor(() => !!buttonNamed(item.sheet.element, open), open);
			buttonNamed(item.sheet.element, open)!.click();

			const builder = () =>
				[...foundry.applications.instances.values()].find((app) =>
					String((app as { title?: string }).title ?? '').startsWith(`${shield.name}: `),
				) as unknown as TestSheet | undefined;
			await waitFor(
				() => !!builder()?.element?.querySelector('.nimble-rule-card'),
				'the Rules Builder',
			);
			const card = builder()!.element.querySelector<HTMLElement>('.nimble-rule-card')!;
			const toggle = card.querySelector<HTMLButtonElement>(
				'.nimble-rule-card__header button[aria-expanded]',
			);
			if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
			const picker = () =>
				[...card.querySelectorAll<HTMLElement>('.nimble-document-picker')].find((each) =>
					each.textContent?.includes(lightUuid),
				);
			await waitFor(() => !!picker(), 'the Light picker');
			dropOn(picker()!, { type: 'Item', uuid: flyUuid });

			await waitFor(
				() =>
					grantedSpells(hero, shield.id)
						.map(({ name }) => name)
						.join() === 'Fly',
				'Fly in place of Light',
			);
			await builder()!.close();
			await item.sheet.close();
		}, 30_000);

		test('a delete of the shield removes its row', async () => {
			await deleteRow(hero, shield, 'inventory');
			await waitFor(() => grantedSpells(hero, shield.id).length === 0, 'the row to go');
		}, 30_000);
	});

	describe('a subclass gives its named spell', () => {
		test('the hero with the subclass has the row, and loses it with the subclass', async () => {
			const [subclass] = await hero.createEmbeddedDocuments('Item', [
				{
					name: `${TEST_PREFIX} Order of Light`,
					type: 'subclass',
					system: { rules: [grantRule(lightUuid)] },
				},
			]);
			await waitFor(() => grantedSpells(hero, subclass!.id).length === 1, 'the Granted Spell');

			await (hero as unknown as Actor).deleteEmbeddedDocuments('Item', [subclass!.id]);
			await waitFor(() => grantedSpells(hero, subclass!.id).length === 0, 'the row to go');
		}, 30_000);
	});

	describe('a misc object gives its spell while the hero has it', () => {
		let wand: TestItem;

		beforeAll(async () => {
			[wand] = await hero.createEmbeddedDocuments('Item', [objectData('Wand of Light', 'misc')]);
		});

		test('the row is there while the hero holds the object, unequipped', async () => {
			await waitFor(() => grantedSpells(hero, wand.id).length === 1, 'the Granted Spell');
			expect(hero.items.get(wand.id)!.system.equipped).toBe(false);
		}, 30_000);

		test('a give to another hero removes the row, and the ally gets their own Granted Spell', async () => {
			const sheet = await openSheet(hero);
			await openTab(sheet, 'inventory');
			const row = rowOf(sheet, wand.id)!;
			buttonNamed(row, t('NIMBLE.actorSheet.hero.inventory.actions', { name: wand.name }))!.click();
			await waitFor(() => !!row.querySelector('[role="menu"]'), 'the share menu');
			[...row.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
				.find((item) => item.textContent?.trim() === ally.name)!
				.click();
			const confirm = () =>
				document.querySelector<HTMLButtonElement>('.application.dialog button[data-action="yes"]');
			await waitFor(() => !!confirm(), 'the Give confirm');
			confirm()!.click();

			await waitFor(() => !hero.items.get(wand.id), 'the wand to leave the hero');
			await waitFor(() => grantedSpells(hero, wand.id).length === 0, "the giver's row to go");
			const given = ally.items.contents.find((item) => item.name === wand.name);
			await waitFor(() => !!given && grantedSpells(ally, given.id).length === 1, "the ally's row");
		}, 30_000);
	});

	describe('more than one grant, and the hero’s own spell', () => {
		let first: TestItem;
		let second: TestItem;
		let own: TestItem;

		beforeAll(async () => {
			const light = (await fromUuid(lightUuid)) as unknown as { toObject(): object };
			[own] = await hero.createEmbeddedDocuments('Item', [
				{ ...light.toObject(), _stats: { compendiumSource: lightUuid } },
			]);
			[first, second] = await hero.createEmbeddedDocuments('Item', [
				objectData('First Lantern', 'misc'),
				objectData('Second Lantern', 'misc'),
			]);
		});

		test('two sources of the same spell give two rows, beside the one the hero added', async () => {
			await waitFor(
				() =>
					grantedSpells(hero, first.id).length === 1 && grantedSpells(hero, second.id).length === 1,
				'a row for each lantern',
			);
			expect(ownLights(hero).map(({ id }) => id)).toEqual([own.id]);
		}, 30_000);

		test('the end of a grant leaves the spell the hero added as it was', async () => {
			await deleteRow(hero, first, 'inventory');
			await deleteRow(hero, second, 'inventory');
			await waitFor(() => grantedSpells(hero).length === 0, 'the Granted Spells to go');
			expect(hero.items.get(own.id)).toBeTruthy();
			expect(hero.items.get(own.id)!.flags.nimble?.grantedSpell).toBeUndefined();
		}, 30_000);
	});

	describe('a spell the hero knows from a school', () => {
		let mage: TestActor;
		let dartUuid = '';
		let known: TestItem;
		let focus: TestItem;

		const darts = () =>
			mage.items.contents.filter((item) => item.type === 'spell' && item.name === 'Flame Dart');

		beforeAll(async () => {
			mage = (await buildCharacter({
				name: `${TEST_PREFIX} Mage`,
				className: 'Mage',
			})) as unknown as TestActor;
			const pack = game.packs.get(`${game.system.id}.nimble-spells`)!;
			const index = await pack.getIndex();
			const entry = index.contents.find((each) => each.name === 'Flame Dart')!;
			dartUuid = `Compendium.${pack.collection}.Item.${entry._id}`;
			// Elemental Spellcasting gives the Fire cantrips; the creation window adds them as plain copies.
			const dart = (await fromUuid(dartUuid)) as unknown as { toObject(): object };
			if (!darts().length) {
				await mage.createEmbeddedDocuments('Item', [
					{ ...dart.toObject(), _stats: { compendiumSource: dartUuid } },
				]);
			}
			[known] = darts();
			[focus] = await mage.createEmbeddedDocuments('Item', [
				{
					...objectData('Ember Focus', 'misc'),
					system: {
						objectType: 'misc',
						objectSizeType: 'slots',
						slotsRequired: 1,
						rules: [{ ...grantRule(dartUuid), id: 'grantDart' }],
					},
				},
			]);
		}, 60_000);

		test('the grant adds its own row beside the spell from the school', async () => {
			await waitFor(() => grantedSpells(mage, focus.id).length === 1, 'the Granted Flame Dart');
			expect(darts()).toHaveLength(2);
			expect(mage.items.get(known.id)!.flags.nimble?.grantedSpell).toBeUndefined();
		}, 30_000);

		test('the end of the grant leaves the spell from the school as it was', async () => {
			await deleteRow(mage, focus, 'inventory');
			await waitFor(() => grantedSpells(mage).length === 0, 'the Granted Flame Dart to go');
			expect(darts().map(({ id }) => id)).toEqual([known.id]);
			await mage.sheet.close();
		}, 30_000);
	});
});
