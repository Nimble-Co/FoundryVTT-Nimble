/**
 * Live tests for the grant settings of a Granted Spell: always tier X, no mana, and ignore the
 * unlocked tier. A wand (a misc object the hero holds) grants the spell, and each cast goes through
 * `actor.activateItem`, as a sheet click does. The Shadowfrost spend is chosen in the real cast
 * window. Document calls set up the heroes and the wands, and read the results.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { buildCharacter, type CharacterActor } from './builders/buildCharacter.ts';
import {
	getAutomationToggle,
	importPackItem,
	purgeTestDocuments,
	setAutomationToggle,
	settle,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Grant Settings';
const RESOURCE_SPENDING_SETTING = 'automation.resourceSpending';
let resourceSpendingBefore: boolean | null = null;

const t = (key: string, data?: Record<string, string>) =>
	data ? game.i18n.format(key, data) : game.i18n.localize(key);

interface Settings {
	castTier?: number | null;
	mana?: 'normal' | 'none';
	unlockedTier?: 'normal' | 'ignore';
}

interface TestItem {
	id: string;
	name: string;
	type: string;
	flags: Record<string, Record<string, unknown>> & {
		nimble?: { grantedSpell?: { item: string; rule: string } };
	};
	system: { rules?: object[] };
	update(changes: Record<string, unknown>): Promise<unknown>;
}

interface Hero extends CharacterActor {
	items: { get(id: string): TestItem | undefined; contents: TestItem[] };
	system: CharacterActor['system'] & {
		resources: { mana: { current: number; max: number }; highestUnlockedSpellTier: number };
		attributes: { hp: { value: number; max: number; temp: number } };
	};
	sheet: {
		element: HTMLElement;
		render(options: object): Promise<unknown>;
		setPosition(position: object): unknown;
		close(): Promise<unknown>;
	};
	createEmbeddedDocuments(type: 'Item', data: object[]): Promise<TestItem[]>;
	activateItem(id: string, options?: object): Promise<CastCard | null>;
	update(changes: Record<string, unknown>): Promise<unknown>;
}

interface CastCard {
	id: string;
	system: {
		castManaSpent: number;
		upcast: { manaSpent?: number } | null;
		costs?: Array<{ kind: string; amount: number }>;
	};
}

const spellUuids = new Map<string, string>();

async function spellUuid(name: string): Promise<string> {
	if (spellUuids.has(name)) return spellUuids.get(name)!;
	const pack = game.packs.get(`${game.system.id}.nimble-spells`)!;
	const entry = (await pack.getIndex()).contents.find((each) => each.name === name)!;
	const uuid = `Compendium.${pack.collection}.Item.${entry._id}`;
	spellUuids.set(name, uuid);
	return uuid;
}

const grantRule = (uuid: string, settings: Settings) => ({
	type: 'grantSpells',
	id: 'grant',
	label: 'Wand spell',
	mode: 'auto',
	uuids: [uuid],
	schools: [],
	tiers: [0],
	predicate: {},
	priority: 1,
	disabled: false,
	...settings,
});

const grantedFrom = (hero: Hero, wand: TestItem) =>
	hero.items.contents.find(
		(item) => item.type === 'spell' && item.flags.nimble?.grantedSpell?.item === wand.id,
	);

/** A wand the hero holds, with a Grant Spells rule for one spell. Returns the wand and its Granted Spell. */
async function giveWand(
	hero: Hero,
	name: string,
	uuid: string,
	settings: Settings = {},
): Promise<{ wand: TestItem; spell: TestItem }> {
	const [wand] = await hero.createEmbeddedDocuments('Item', [
		{
			name: `${TEST_PREFIX} ${name}`,
			type: 'object',
			system: {
				objectType: 'misc',
				objectSizeType: 'slots',
				slotsRequired: 1,
				rules: [grantRule(uuid, settings)],
			},
		},
	]);
	await waitFor(() => !!grantedFrom(hero, wand!), `the Granted Spell of ${name}`);
	await settle(300);
	return { wand: wand!, spell: grantedFrom(hero, wand!)! };
}

async function setSettings(wand: TestItem, uuid: string, settings: Settings): Promise<void> {
	await wand.update({ 'system.rules': [grantRule(uuid, settings)] });
	await settle(500);
}

const castFast = (hero: Hero, spell: TestItem, options: object = {}) =>
	hero.activateItem(spell.id, { fastForward: true, ...options });

const manaOf = (hero: Hero) => hero.system.resources.mana.current;

async function fillMana(hero: Hero): Promise<void> {
	await hero.update({ 'system.resources.mana.current': hero.system.resources.mana.max });
	await settle(200);
}

beforeAll(async () => {
	await purgeTestDocuments(TEST_PREFIX);
	resourceSpendingBefore = getAutomationToggle(RESOURCE_SPENDING_SETTING);
	await setAutomationToggle(RESOURCE_SPENDING_SETTING, true);
});

afterAll(async () => {
	await purgeTestDocuments(TEST_PREFIX);
	if (resourceSpendingBefore !== null) {
		await setAutomationToggle(RESOURCE_SPENDING_SETTING, resourceSpendingBefore);
	}
});

describe('the grant settings on a Mage who has unlocked tier 2', () => {
	let mage: Hero;
	let ignite = '';
	let fly = '';

	beforeAll(async () => {
		mage = (await buildCharacter({
			name: `${TEST_PREFIX} Mage`,
			className: 'Mage',
			level: 4,
		})) as Hero;
		ignite = await spellUuid('Ignite');
		fly = await spellUuid('Fly');
		await settle();
	}, 120_000);

	beforeEach(async () => {
		await fillMana(mage);
	});

	test('the Mage has unlocked tier 2 and mana for the casts', () => {
		expect(mage.system.resources.highestUnlockedSpellTier).toBe(2);
		expect(mage.system.resources.mana.max).toBeGreaterThanOrEqual(4);
	});

	test('with every setting at normal, a Granted Spell costs and gates like a known spell', async () => {
		const { spell: grantedIgnite } = await giveWand(mage, 'Wand of Ignite', ignite);
		const { spell: grantedFly } = await giveWand(mage, 'Wand of Fly', fly);

		const before = manaOf(mage);
		const card = await castFast(mage, grantedIgnite);
		expect(card?.system.castManaSpent).toBe(1);
		expect(manaOf(mage)).toBe(before - 1);

		expect(await castFast(mage, grantedFly), 'Fly is above the unlocked tier').toBeNull();
		expect(manaOf(mage)).toBe(before - 1);
	}, 60_000);

	test('always tier 2 casts Ignite at tier 2, for 2 mana', async () => {
		const { spell } = await giveWand(mage, 'Wand of Ignite at tier 2', ignite, { castTier: 2 });

		const before = manaOf(mage);
		const card = await castFast(mage, spell);
		expect(card?.system.upcast?.manaSpent).toBe(2);
		expect(card?.system.castManaSpent).toBe(2);
		expect(manaOf(mage)).toBe(before - 2);
	}, 60_000);

	test('always tier 3 is refused while the grant keeps the unlocked tier', async () => {
		const { spell } = await giveWand(mage, 'Wand of Ignite at tier 3', ignite, { castTier: 3 });

		const before = manaOf(mage);
		expect(await castFast(mage, spell)).toBeNull();
		expect(manaOf(mage)).toBe(before);
	}, 60_000);

	test('no mana casts with no mana spent, and an upcast pays only the mana above', async () => {
		const { spell } = await giveWand(mage, 'Free Wand of Ignite', ignite, { mana: 'none' });

		const before = manaOf(mage);
		const card = await castFast(mage, spell);
		expect(card, 'the cast goes ahead').toBeTruthy();
		expect(card!.system.castManaSpent).toBe(0);
		expect(card!.system.costs ?? [], 'the card names no mana cost').toEqual([]);
		expect(manaOf(mage)).toBe(before);

		const upcast = await castFast(mage, spell, { upcast: { manaToSpend: 2 } });
		expect(upcast?.system.upcast?.manaSpent).toBe(2);
		expect(upcast?.system.castManaSpent).toBe(1);
		expect(manaOf(mage)).toBe(before - 1);
	}, 60_000);

	test('no mana leaves the other costs from rules in place', async () => {
		const source = (await fromUuid(ignite)) as unknown as { toObject(): Record<string, unknown> };
		const bloodSpark = (await Item.create({
			...source.toObject(),
			_id: undefined,
			name: `${TEST_PREFIX} Blood Spark`,
			'system.rules': [
				{
					type: 'resourceCost',
					id: 'bloodPrice',
					label: 'Blood price',
					kind: 'hp',
					spendMode: 'fixed',
					amount: '2',
					predicate: {},
					priority: 1,
					disabled: false,
				},
			],
		} as never)) as unknown as { uuid: string };
		const { spell } = await giveWand(mage, 'Blood Wand', bloodSpark.uuid, { mana: 'none' });
		await mage.update({ 'system.attributes.hp.value': mage.system.attributes.hp.max });
		await settle(200);

		const mana = manaOf(mage);
		const hp = mage.system.attributes.hp.value;
		const card = await castFast(mage, spell);
		expect(card, 'the cast goes ahead').toBeTruthy();
		expect(manaOf(mage)).toBe(mana);
		expect(mage.system.attributes.hp.value).toBe(hp - 2);
	}, 60_000);

	test('ignore the unlocked tier casts Fly (tier 3), and an upcast above it is refused', async () => {
		const { spell } = await giveWand(mage, 'Wand of Fly above the tier', fly, {
			unlockedTier: 'ignore',
		});

		const before = manaOf(mage);
		expect(await castFast(mage, spell, { upcast: { manaToSpend: 4 } })).toBeNull();
		expect(manaOf(mage)).toBe(before);

		const card = await castFast(mage, spell);
		expect(card?.system.castManaSpent).toBe(3);
		expect(manaOf(mage)).toBe(before - 3);
	}, 60_000);

	test('ignore the unlocked tier still stops an upcast of Ignite at the unlocked tier', async () => {
		const { spell } = await giveWand(mage, 'Wand of Ignite, any tier', ignite, {
			unlockedTier: 'ignore',
		});

		const before = manaOf(mage);
		expect(await castFast(mage, spell, { upcast: { manaToSpend: 3 } })).toBeNull();
		expect(manaOf(mage)).toBe(before);

		const card = await castFast(mage, spell, { upcast: { manaToSpend: 2 } });
		expect(card?.system.upcast?.manaSpent).toBe(2);
	}, 60_000);

	test("the hero's own copy keeps the normal limits", async () => {
		await giveWand(mage, 'Free Wand of Fly', fly, { mana: 'none', unlockedTier: 'ignore' });
		const [ownFly] = await mage.createEmbeddedDocuments('Item', [
			{
				...((await fromUuid(fly)) as unknown as { toObject(): object }).toObject(),
				_id: undefined,
			},
		]);
		const [ownIgnite] = await mage.createEmbeddedDocuments('Item', [
			{
				...((await fromUuid(ignite)) as unknown as { toObject(): object }).toObject(),
				_id: undefined,
			},
		]);
		await settle(300);

		const before = manaOf(mage);
		expect(await castFast(mage, ownFly!), 'the own Fly is above the unlocked tier').toBeNull();
		const card = await castFast(mage, ownIgnite!);
		expect(card?.system.castManaSpent).toBe(1);
		expect(manaOf(mage)).toBe(before - 1);
	}, 60_000);

	test('an edit of the setting on the wand changes the next cast of its Granted Spell', async () => {
		const { wand, spell } = await giveWand(mage, 'Wand of Fly, edited', fly);

		const before = manaOf(mage);
		expect(await castFast(mage, spell)).toBeNull();

		await setSettings(wand, fly, { mana: 'none', unlockedTier: 'ignore' });
		expect(grantedFrom(mage, wand)?.id, 'the same Granted Spell stays').toBe(spell.id);

		const card = await castFast(mage, spell);
		expect(card, 'the cast goes ahead').toBeTruthy();
		expect(card!.system.castManaSpent).toBe(0);
		expect(manaOf(mage)).toBe(before);
	}, 60_000);
});

describe('a free use that lets the player pick a spell', () => {
	let mage: Hero;

	beforeAll(async () => {
		mage = (await buildCharacter({
			name: `${TEST_PREFIX} Mage Spell Pick`,
			className: 'Mage',
			level: 4,
		})) as Hero;
		await mage.createEmbeddedDocuments('Item', [
			{
				name: `${TEST_PREFIX} Spell Pick`,
				type: 'feature',
				system: {
					rules: [
						{
							type: 'useItemFree',
							id: 'spellPick',
							label: 'Spell pick',
							uses: 'spell',
							spellTiers: { lowest: 0, highest: 9 },
							triggers: ['onSpellCast'],
							how: 'button',
							freeOf: ['uses', 'mana'],
							predicate: {},
							priority: 1,
							disabled: false,
						},
					],
				},
			},
		]);
		await settle();
	}, 120_000);

	afterAll(async () => {
		for (const app of [...foundry.applications.instances.values()] as Array<{
			constructor: { name: string };
			close(): Promise<unknown>;
		}>) {
			if (app.constructor.name === 'ChoiceDialog') await app.close();
		}
	});

	test('lists a Granted Spell above the unlocked tier when its grant ignores the unlocked tier', async () => {
		const fly = await spellUuid('Fly');
		const ignite = await spellUuid('Ignite');
		await giveWand(mage, 'Wand of Fly, kept tier', fly);
		await giveWand(mage, 'Wand of Fly, any tier', fly, { unlockedTier: 'ignore' });
		const [ownIgnite] = await mage.createEmbeddedDocuments('Item', [
			{
				...((await fromUuid(ignite)) as unknown as { toObject(): object }).toObject(),
				_id: undefined,
			},
			{
				...((await fromUuid(fly)) as unknown as { toObject(): object }).toObject(),
				_id: undefined,
			},
		]);
		await fillMana(mage);

		const sidebar = ui.sidebar as unknown as {
			expand(): void;
			changeTab(tab: string, group: string): void;
		};
		sidebar.expand();
		sidebar.changeTab('chat', 'primary');
		await settle(300);
		const card = await castFast(mage, ownIgnite!);
		expect(card, 'the Ignite card').toBeTruthy();

		const button = () =>
			document.querySelector<HTMLButtonElement>(
				`#sidebar [data-message-id="${card!.id}"] .nimble-card-events__line[data-event-kind="freeUse"] button.nimble-card-events__action`,
			);
		await waitFor(() => !!button(), 'the free use button on the Ignite card', { timeout: 15_000 });
		button()!.click();

		const chooser = () =>
			(
				[...foundry.applications.instances.values()] as Array<{
					constructor: { name: string };
					element?: HTMLElement;
				}>
			).find((app) => app.constructor.name === 'ChoiceDialog' && !!app.element?.isConnected);
		await waitFor(() => !!chooser(), 'the spell list', { timeout: 15_000 });
		await settle(300);
		const root = chooser()!.element!;
		const rowsOf = () =>
			[...root.querySelectorAll<HTMLElement>('[role=radio]')].map(
				(row) => row.textContent?.replace(/\s+/g, ' ').trim() ?? '',
			);
		expect(rowsOf().some((row) => row.includes('Ignite'))).toBe(true);

		const tier3 = [...root.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((tab) =>
			tab.textContent?.trim().startsWith(t('NIMBLE.spells.tiers.tier3')),
		);
		expect(tier3, 'a Tier 3 tab').toBeTruthy();
		tier3!.click();
		await settle(300);

		const tier3Rows = rowsOf();
		expect(tier3Rows, 'one Fly: the one whose grant ignores the unlocked tier').toHaveLength(1);
		expect(tier3Rows[0]).toContain('Fly');
	}, 120_000);
});

describe('the grant settings on a Shadowmancer', () => {
	test('always tier 2 wins over the class cast at the highest tier', async () => {
		const shadowmancer = (await buildCharacter({
			name: `${TEST_PREFIX} Shadowmancer Pin`,
			className: 'Shadowmancer',
			level: 10,
		})) as Hero;
		const trap = await spellUuid('Shadow Trap');
		const { spell } = await giveWand(shadowmancer, 'Wand of Shadow Trap', trap, { castTier: 2 });
		const [own] = await shadowmancer.createEmbeddedDocuments('Item', [
			{
				...((await fromUuid(trap)) as unknown as { toObject(): object }).toObject(),
				_id: undefined,
			},
		]);
		await settle(300);
		expect(shadowmancer.system.resources.highestUnlockedSpellTier).toBe(4);

		const granted = await castFast(shadowmancer, spell);
		expect(granted?.system.upcast?.manaSpent).toBe(2);

		const ownCard = await castFast(shadowmancer, own!);
		expect(ownCard?.system.upcast?.manaSpent).toBe(4);
	}, 120_000);

	describe('ignore the unlocked tier offers the use options of the spell', () => {
		let shadowmancer: Hero;

		const pilferedPower = () => {
			const item = shadowmancer.items.contents.find((each) => each.name === 'Pilfered Power')!;
			const pools = item.flags[game.system.id]?.chargePools as
				| Record<string, { current: number }>
				| undefined;
			return pools?.['pilfered-power']?.current;
		};

		const rollWindowRoot = () =>
			[...document.querySelectorAll<HTMLElement>('.application.nimble-roll-window')].at(-1) ?? null;

		const buttonNamed = (root: ParentNode, name: string) =>
			[...root.querySelectorAll<HTMLButtonElement>('button')].find(
				(button) =>
					button.getAttribute('aria-label') === name || button.textContent?.trim() === name,
			);

		beforeAll(async () => {
			shadowmancer = (await buildCharacter({
				name: `${TEST_PREFIX} Shadowmancer Shadowfrost`,
				className: 'Shadowmancer',
				level: 5,
			})) as Hero;
			await importPackItem(
				shadowmancer as never,
				'nimble-class-features',
				(entry) => entry.name === 'Shadowfrost',
			);
			await shadowmancer.update({ 'system.attributes.hp.temp': 12 });
			await settle();
		}, 120_000);

		afterAll(async () => {
			await shadowmancer?.sheet.close();
		});

		test('Rimeblades (tier 4) at unlocked tier 2 offers the Shadowfrost spend, and pays it', async () => {
			expect(shadowmancer.system.resources.highestUnlockedSpellTier).toBe(2);
			const { spell } = await giveWand(
				shadowmancer,
				'Wand of Rimeblades',
				await spellUuid('Rimeblades'),
				{ unlockedTier: 'ignore' },
			);
			const powerBefore = pilferedPower();

			await shadowmancer.sheet.render({ force: true });
			await waitFor(
				() => !!shadowmancer.sheet.element?.querySelector('[role="tab"]'),
				'the sheet to render',
			);
			shadowmancer.sheet.setPosition({ left: 40, top: 40, width: 760, height: 900 });
			await settle(300);
			const sheet = shadowmancer.sheet.element;
			const tabName = t('NIMBLE.actorSheet.hero.tabs.spells');
			[...sheet.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
				.find((each) =>
					(each.getAttribute('aria-label') || each.textContent || '').trim().startsWith(tabName),
				)!
				.click();
			await waitFor(
				() => !!sheet.querySelector(`[data-row-id="${CSS.escape(spell.id)}"]`),
				'the Rimeblades row',
			);
			sheet
				.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(spell.id)}"]`)!
				.querySelector<HTMLButtonElement>('button.use, button.main')!
				.click();
			await waitFor(() => !!rollWindowRoot(), 'the cast window', { timeout: 15_000 });
			await settle(500);
			const root = rollWindowRoot()!;

			const label = t('NIMBLE.useOptions.spendEntry', {
				cost: '10 temp HP',
				name: 'Shadowfrost',
			});
			const spend = buttonNamed(root, label);
			expect(spend, `a "${label}" Spend button`).toBeTruthy();
			spend!.click();
			await settle(300);

			const before = new Set(game.messages.contents.map((message) => message.id!));
			root.querySelector<HTMLButtonElement>('.foot button:last-of-type')!.click();
			await waitFor(
				() => game.messages.contents.some((message) => !before.has(message.id!)),
				'the Rimeblades card',
				{ timeout: 20_000 },
			);
			await settle(800);

			expect(shadowmancer.system.attributes.hp.temp).toBe(2);
			expect(pilferedPower()).toBe(powerBefore);
		}, 120_000);
	});
});
