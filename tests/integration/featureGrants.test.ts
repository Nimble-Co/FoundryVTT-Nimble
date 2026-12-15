/**
 * Live tests for the Granted Spells that a class feature names. A level 14 Shadowmancer goes to
 * level 15 through the sheet's Level Up button and the level-up window, as a player does. Enveloped
 * by the Master then gives Dragonform, and Cryomancer's Reprisal gives the Ice spells above the
 * unlocked tier. Each cast goes through the Spells tab row and the real cast window. Document calls
 * set up the heroes and read the results.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildCharacter, type CharacterActor } from './builders/buildCharacter.ts';
import {
	getAutomationToggle,
	importPackItem,
	oldSheetOf,
	purgeTestDocuments,
	realClick,
	setAutomationToggle,
	settle,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Feature Grants';
const RESOURCE_SPENDING_SETTING = 'automation.resourceSpending';
let resourceSpendingBefore: boolean | null = null;

const t = (key: string, data?: Record<string, string>) =>
	data ? game.i18n.format(key, data) : game.i18n.localize(key);

interface TestItem {
	id: string;
	name: string;
	type: string;
	flags: Record<string, Record<string, unknown>>;
	system: { rules?: object[] };
}

interface Hero extends CharacterActor {
	items: { get(id: string): TestItem | undefined; contents: TestItem[] };
	levels: { character: number };
	system: CharacterActor['system'] & {
		levelUpHistory: unknown[];
		resources: { highestUnlockedSpellTier: number };
		attributes: {
			hp: { value: number; max: number; temp: number };
			wounds: { value: number; max: number };
		};
	};
	sheet: {
		element: HTMLElement;
		render(options: object): Promise<unknown>;
		setPosition(position: object): unknown;
		close(): Promise<unknown>;
	};
	createEmbeddedDocuments(type: 'Item', data: object[]): Promise<TestItem[]>;
	update(changes: Record<string, unknown>): Promise<unknown>;
}

const itemNamed = (hero: Hero, name: string, type = 'spell') =>
	hero.items.contents.find((item) => item.type === type && item.name === name);

const linkOf = (item: TestItem | undefined) => item?.flags[game.system.id]?.grantedSpell;

const pilferedPower = (hero: Hero) => {
	const item = itemNamed(hero, 'Pilfered Power', 'feature')!;
	const pools = item.flags[game.system.id]?.chargePools as
		| Record<string, { current: number }>
		| undefined;
	return pools?.['pilfered-power']?.current;
};

const buttonNamed = (root: ParentNode, name: string) =>
	[...root.querySelectorAll<HTMLButtonElement>('button')].find(
		(button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name,
	);

const rollWindowRoot = () =>
	[...document.querySelectorAll<HTMLElement>('.application.nimble-roll-window')].at(-1) ?? null;

/**
 * Opens the sheet and presses Level Up, then takes average HP and spends what the window still asks
 * for. Returns the cost line of each spell card the window shows, by spell name.
 */
async function levelUpThroughSheet(hero: Hero): Promise<Map<string, string>> {
	const levelBefore = hero.levels.character;
	await hero.sheet.render({ force: true });
	await waitFor(() => !!hero.sheet.element?.querySelector('aside.rail'), 'the sheet rail');
	await settle(300);
	buttonNamed(hero.sheet.element, t('NIMBLE.prompts.levelUp'))!.click();

	await waitFor(
		() => !!document.querySelector('.nimble-hit-point-selection'),
		'the level up window',
	);
	const root = document
		.querySelector('.nimble-hit-point-selection')!
		.closest('.application') as HTMLElement;
	root.querySelector<HTMLInputElement>('input[type="radio"][value="average"]')!.click();
	await settle(500);
	await waitFor(
		() => root.querySelectorAll('.spell-card .spell-card__meta').length > 0,
		'the spell cards of the level up window',
	);
	await settle(500);
	const spellCosts = new Map(
		[...root.querySelectorAll<HTMLElement>('.spell-card')].map((card) => [
			card.querySelector('.spell-card__name')?.textContent?.replace(/,$/, '').trim() ?? '',
			card.querySelector('.spell-card__mana')?.textContent?.trim() ?? '',
		]),
	);

	const submit = () =>
		[...root.querySelectorAll<HTMLButtonElement>('.nimble-sheet__footer button')][0]!;
	for (let i = 0; i < 20 && submit().disabled; i += 1) {
		const increment = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
			(button) =>
				!button.disabled && button.getAttribute('aria-label') === 'Increment Skill Points',
		);
		if (!increment) break;
		increment.click();
		await settle(150);
	}
	expect(submit().disabled, 'the level up window can be submitted').toBe(false);
	submit().click();

	await waitFor(() => hero.levels.character > levelBefore, 'the level up to be applied', {
		timeout: 20_000,
	});
	await settle(1500);
	return spellCosts;
}

/** Opens the Spells tab and returns the row of the spell. */
async function spellRow(hero: Hero, spell: TestItem): Promise<HTMLElement> {
	await hero.sheet.render({ force: true });
	await waitFor(() => !!hero.sheet.element?.querySelector('[role="tab"]'), 'the sheet tabs');
	hero.sheet.setPosition({ left: 40, top: 40, width: 760, height: 900 });
	await settle(300);
	const sheet = hero.sheet.element;
	const tabName = t('NIMBLE.actorSheet.hero.tabs.spells');
	[...sheet.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
		.find((each) =>
			(each.getAttribute('aria-label') || each.textContent || '').trim().startsWith(tabName),
		)!
		.click();
	const selector = `[data-row-id="${CSS.escape(spell.id)}"]`;
	await waitFor(() => !!sheet.querySelector(selector), `the ${spell.name} row`);
	return sheet.querySelector<HTMLElement>(selector)!;
}

/**
 * Casts the spell from its row, picks the Spend of the feature in the cast window, and waits for the
 * card. Returns the card and the Spend buttons as the window showed them.
 */
async function castWithSpend(hero: Hero, spell: TestItem, feature: string | null) {
	(await spellRow(hero, spell))
		.querySelector<HTMLButtonElement>('button.use, button.main')!
		.click();
	await waitFor(() => !!rollWindowRoot(), 'the cast window', { timeout: 15_000 });
	await settle(500);
	const root = rollWindowRoot()!;
	const spendButtons = [...root.querySelectorAll<HTMLButtonElement>('button.spend')].map(
		(button) => ({
			label: button.textContent?.trim() ?? '',
			pressed: button.getAttribute('aria-pressed') === 'true',
		}),
	);
	if (feature) {
		const spend = [...root.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
			(button.textContent ?? '').includes(feature),
		);
		expect(spend, `a Spend button of ${feature}`).toBeTruthy();
		spend!.click();
		await settle(300);
	}
	const before = new Set(game.messages.contents.map((message) => message.id!));
	root.querySelector<HTMLButtonElement>('.foot button:last-of-type')!.click();
	await waitFor(
		() => game.messages.contents.some((message) => !before.has(message.id!)),
		`the ${spell.name} card`,
		{ timeout: 20_000 },
	);
	await settle(1000);
	const card = game.messages.contents.find((message) => !before.has(message.id!))!;
	return { card, spendButtons };
}

/** The cost line of the spell in the Cast Spell panel of the old sheet's Heroic Actions, opened with clicks. */
async function panelCostOf(hero: Hero, spellName: string): Promise<string> {
	const sheet = oldSheetOf(hero as never) as unknown as {
		element: HTMLElement;
		render(force: boolean): Promise<unknown>;
		close(): Promise<unknown>;
	};
	await sheet.render(true);
	await waitFor(() => !!sheet.element?.querySelector('nav button'), 'the old sheet tabs');
	await settle(300);
	await realClick(buttonNamed(sheet.element, t('Actions'))!);
	const spellLabel = t('NIMBLE.ui.heroicActions.actions.spell.label');
	await waitFor(() => !!buttonNamed(sheet.element, spellLabel), 'the Cast Spell action');
	buttonNamed(sheet.element, spellLabel)!.click();
	const card = () =>
		[...sheet.element.querySelectorAll<HTMLElement>('li.spell-card')].find((each) =>
			each.textContent?.includes(spellName),
		);
	await waitFor(() => !!card(), `the ${spellName} card in the Cast Spell panel`);
	const cost = card()!.querySelector('.spell-card__mana')?.textContent?.trim() ?? '';
	await sheet.close();
	return cost;
}

beforeAll(async () => {
	await purgeTestDocuments(TEST_PREFIX);
	resourceSpendingBefore = getAutomationToggle(RESOURCE_SPENDING_SETTING);
	await setAutomationToggle(RESOURCE_SPENDING_SETTING, true);
});

afterAll(async () => {
	if (resourceSpendingBefore !== null) {
		await setAutomationToggle(RESOURCE_SPENDING_SETTING, resourceSpendingBefore);
	}
	await purgeTestDocuments(TEST_PREFIX);
});

describe('Enveloped by the Master', () => {
	let hero: Hero;
	let windowCosts: Map<string, string>;

	beforeAll(async () => {
		hero = (await buildCharacter({
			name: `${TEST_PREFIX} Red Dragon`,
			className: 'Shadowmancer',
			subclassName: 'Pact of the Red Dragon',
			level: 14,
		})) as Hero;
		await settle();
		windowCosts = await levelUpThroughSheet(hero);
	}, 180_000);

	afterAll(async () => {
		await hero?.sheet.close();
	});

	test('level 15 gives Dragonform as a Granted Spell from the feature, which stays', async () => {
		const feature = itemNamed(hero, 'Enveloped by the Master', 'feature');
		const dragonform = itemNamed(hero, 'Dragonform');

		expect(hero.levels.character).toBe(15);
		expect(feature, 'the level up gave the feature').toBeTruthy();
		expect(linkOf(dragonform)).toEqual({
			item: feature!.id,
			rule: 'enveloped-by-the-master-dragonform',
			stays: true,
		});
		const row = await spellRow(hero, dragonform!);
		expect(row.textContent).toContain(
			t('NIMBLE.actorSheet.shared.grantedBy', { source: 'Enveloped by the Master' }),
		);

		await hero.update({ 'system.attributes.hp.temp': 1 });
		await settle(800);
		expect(itemNamed(hero, 'Dragonform'), 'an update does not take the spell away').toBeTruthy();
	}, 60_000);

	test('the level up window shows the 1d4 Wounds on the Dragonform card, and Pilfered Power on a school spell', () => {
		expect(windowCosts.get('Dragonform')).toBe('1d4 Wounds');
		const schoolCosts = [...windowCosts].filter(([name, cost]) => name !== 'Dragonform' && cost);
		expect(schoolCosts.length, 'the window shows a tiered school spell').toBeGreaterThan(0);
		for (const [, cost] of schoolCosts) expect(cost).toMatch(/Pilfered Power|pilfered-power/);
	});

	test('a spell from a school has no link', () => {
		const fireSpell = hero.items.contents.find(
			(item) => item.type === 'spell' && item.name !== 'Dragonform',
		);

		expect(fireSpell, 'the level up gave the school spells too').toBeTruthy();
		expect(linkOf(fireSpell)).toBeUndefined();
	});

	test('Dragonform casts above the unlocked tier for 1d4 Wounds, its only Spend, and no Pilfered Power', async () => {
		await hero.update({ 'system.attributes.wounds.value': 0 });
		const powerBefore = pilferedPower(hero);
		expect(hero.system.resources.highestUnlockedSpellTier).toBeLessThan(9);

		const { card, spendButtons } = await castWithSpend(hero, itemNamed(hero, 'Dragonform')!, null);

		expect(spendButtons).toEqual([
			{ label: expect.stringContaining('(Enveloped by the Master)'), pressed: true },
		]);
		expect(spendButtons[0]!.label).toMatch(/Wounds/);
		expect(await panelCostOf(hero, 'Dragonform')).toBe('1d4 Wounds');

		const wounds = hero.system.attributes.wounds.value;
		expect(wounds).toBeGreaterThanOrEqual(1);
		expect(wounds).toBeLessThanOrEqual(4);
		expect(pilferedPower(hero)).toBe(powerBefore);
		expect(card.speaker.actor).toBe(hero.id);
	}, 120_000);
});

describe("Cryomancer's Reprisal", () => {
	let hero: Hero;
	let windowCosts: Map<string, string>;
	let maxHpInWindow: number;

	beforeAll(async () => {
		hero = (await buildCharacter({
			name: `${TEST_PREFIX} Abyssal Depths`,
			className: 'Shadowmancer',
			subclassName: 'Pact of the Abyssal Depths',
			level: 14,
		})) as Hero;
		// The builder leaves out the subclass features below 15. The level up gives their Ice spells.
		await importPackItem(
			hero as never,
			'nimble-class-features',
			(entry) => entry.name === 'Master of Nightfrost',
		);
		await settle();
		maxHpInWindow = hero.system.attributes.hp.max;
		windowCosts = await levelUpThroughSheet(hero);
	}, 180_000);

	afterAll(async () => {
		await hero?.sheet.close();
	});

	test('the level up window shows half the max HP before the level up on the granted Ice spell cards', () => {
		const half = `${Math.floor(maxHpInWindow / 2)} HP`;

		expect(windowCosts.get('Glacier Strike')).toBe(half);
		expect(windowCosts.get('Arctic Annihilation')).toBe(half);
	});

	test('level 15 gives the Ice spells above the unlocked tier as Granted Spells from the feature', () => {
		const feature = itemNamed(hero, "Cryomancer's Reprisal", 'feature');

		expect(feature, 'the level up gave the feature').toBeTruthy();
		for (const name of ['Glacier Strike', 'Arctic Annihilation']) {
			expect(linkOf(itemNamed(hero, name)), name).toEqual({
				item: feature!.id,
				rule: 'cryomancers-reprisal-ice-spells',
				stays: true,
			});
		}
		const arcticBlast = itemNamed(hero, 'Arctic Blast');
		expect(arcticBlast, 'the level up gave the Ice school spells').toBeTruthy();
		expect(linkOf(arcticBlast)).toBeUndefined();
	});

	test('Arctic Annihilation (tier 9) casts for half the max HP, its only Spend, and no Pilfered Power', async () => {
		await hero.update({ 'system.attributes.hp.value': hero.system.attributes.hp.max });
		const powerBefore = pilferedPower(hero);
		const { max } = hero.system.attributes.hp;

		const { spendButtons } = await castWithSpend(
			hero,
			itemNamed(hero, 'Arctic Annihilation')!,
			null,
		);

		expect(spendButtons).toEqual([
			{ label: expect.stringContaining("HP (Cryomancer's Reprisal)"), pressed: true },
		]);
		expect(hero.system.attributes.hp.value).toBe(max - Math.floor(max / 2));
		expect(pilferedPower(hero)).toBe(powerBefore);
	}, 120_000);

	test('the Cast Spell panel shows the HP on the Granted Spells and Pilfered Power on a known Ice spell', async () => {
		await hero.update({ 'system.attributes.hp.value': hero.system.attributes.hp.max });
		const half = `${Math.floor(hero.system.attributes.hp.max / 2)} HP`;

		expect(await panelCostOf(hero, 'Glacier Strike')).toBe(half);
		expect(await panelCostOf(hero, 'Arctic Annihilation')).toBe(half);
		expect(await panelCostOf(hero, 'Arctic Blast')).toMatch(/Pilfered Power|pilfered-power/);
	}, 120_000);

	test('an Ice spell the hero already has keeps its normal cost, with the HP as a choice', async () => {
		await hero.update({ 'system.attributes.hp.value': hero.system.attributes.hp.max });
		const powerBefore = pilferedPower(hero)!;
		const hp = hero.system.attributes.hp.value;

		const { spendButtons } = await castWithSpend(hero, itemNamed(hero, 'Arctic Blast')!, null);

		expect(spendButtons).toEqual([
			{ label: expect.stringContaining('Pilfered Power'), pressed: true },
			{ label: expect.stringContaining("HP (Cryomancer's Reprisal)"), pressed: false },
		]);
		expect(hero.system.attributes.hp.value).toBe(hp);
		expect(pilferedPower(hero)).toBe(powerBefore - 1);
	}, 120_000);
});
