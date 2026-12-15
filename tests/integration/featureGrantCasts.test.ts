/**
 * Live tests for Firebrand, We'll ALL Burn! and Shadowfrost, each cast on a real hero. The heroes level
 * up through the sheet's Level Up button and the level-up window, as a player does, and cast from
 * the Spells tab row and the real cast window. Firebrand casts from a real Initiative roll on the
 * sheet rail. Saves and damage go through the card buttons. Document calls set up the heroes, the
 * scene and the chosen spells, and read the results.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildCharacter, type CharacterActor } from './builders/buildCharacter.ts';
import {
	createViewedTestScene,
	getAutomationToggle,
	importPackItem,
	messageNode,
	placeToken,
	purgeTestDocuments,
	realClick,
	setAutomationToggle,
	settle,
	targetToken,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Feature Grant Casts';
const RESOURCE_SPENDING_SETTING = 'automation.resourceSpending';
let resourceSpendingBefore: boolean | null = null;
let scene: Scene;

const t = (key: string, data?: Record<string, string>) =>
	data ? game.i18n.format(key, data) : game.i18n.localize(key);

interface TestItem {
	id: string;
	name: string;
	type: string;
	flags: Record<string, Record<string, unknown>>;
	system: { rules?: object[]; tier?: number };
}

interface Hero extends CharacterActor {
	items: { get(id: string): TestItem | undefined; contents: TestItem[] };
	levels: { character: number };
	statuses: Set<string>;
	system: CharacterActor['system'] & {
		resources: { highestUnlockedSpellTier: number; mana: { current: number } };
		attributes: { hp: { value: number; max: number; temp: number } };
	};
	sheet: {
		element: HTMLElement;
		rendered: boolean;
		render(options: object): Promise<unknown>;
		setPosition(position: object): unknown;
		close(): Promise<unknown>;
	};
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

const newMessages = (before: Set<string>) =>
	game.messages.contents.filter((message) => !before.has(message.id!));

const messageIds = () => new Set(game.messages.contents.map((message) => message.id!));

/**
 * Opens the sheet and presses Level Up, takes average HP, presses the Select button of each name in
 * `picks` (by its aria label), and spends what the window still asks for. Returns the spell choices
 * as the window showed them: the label and the spells offered.
 */
async function levelUpThroughSheet(hero: Hero, picks: string[] = []) {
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

	const choices = [...root.querySelectorAll<HTMLElement>('.spell-selection')].map((group) => ({
		label: group.querySelector('.spell-selection__label')?.textContent?.trim() ?? '',
		spells: [...group.querySelectorAll('.spell-row__name')].map(
			(name) => name.textContent?.trim() ?? '',
		),
	}));
	for (const pick of picks) {
		const select = buttonNamed(root, pick);
		expect(select, `the button ${pick}`).toBeTruthy();
		await realClick(select!);
	}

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
	return choices;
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

/** The Spend buttons of an open cast window, as it shows them. */
const spendButtonsOf = (root: HTMLElement) =>
	[...root.querySelectorAll<HTMLButtonElement>('button.spend')].map((button) => ({
		label: button.textContent?.trim() ?? '',
		pressed: button.getAttribute('aria-pressed') === 'true',
	}));

/** Casts the spell from its row through the cast window, and waits for the card. */
async function castFromRow(hero: Hero, spell: TestItem) {
	(await spellRow(hero, spell))
		.querySelector<HTMLButtonElement>('button.use, button.main')!
		.click();
	await waitFor(() => !!rollWindowRoot(), 'the cast window', { timeout: 15_000 });
	await settle(500);
	const root = rollWindowRoot()!;
	const spendButtons = spendButtonsOf(root);
	const before = messageIds();
	root.querySelector<HTMLButtonElement>('.foot button:last-of-type')!.click();
	await waitFor(() => newMessages(before).length > 0, `the ${spell.name} card`, {
		timeout: 20_000,
	});
	await settle(1000);
	return { card: newMessages(before)[0]!, spendButtons };
}

/** A target creature on the scene. */
async function placeGoblin(name: string, gx: number, gy: number) {
	const goblin = (await Actor.create({
		name: `${TEST_PREFIX} ${name}`,
		type: 'npc',
		system: { attributes: { hp: { value: 200, max: 200 } } },
	} as Actor.CreateData))!;
	const token = await placeToken(scene, {
		name: goblin.name!,
		actor: goblin,
		gx,
		gy,
		disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
		actorLink: true,
	});
	return { goblin: goblin as unknown as { statuses: Set<string> }, token };
}

async function placeHero(hero: Hero, gx: number, gy: number) {
	return placeToken(scene, {
		name: hero.name!,
		actor: hero as unknown as Actor,
		gx,
		gy,
		disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		actorLink: true,
	});
}

beforeAll(async () => {
	await purgeTestDocuments(TEST_PREFIX);
	resourceSpendingBefore = getAutomationToggle(RESOURCE_SPENDING_SETTING);
	await setAutomationToggle(RESOURCE_SPENDING_SETTING, true);
	scene = await createViewedTestScene(`${TEST_PREFIX} Scene`);
});

afterAll(async () => {
	for (const combat of game.combats.contents.filter((each) => each.scene?.id === scene?.id)) {
		await combat.delete().catch(() => {});
	}
	if (resourceSpendingBefore !== null) {
		await setAutomationToggle(RESOURCE_SPENDING_SETTING, resourceSpendingBefore);
	}
	await purgeTestDocuments(TEST_PREFIX);
});

describe("We'll ALL Burn!", () => {
	let hero: Hero;
	let heroToken: TokenDocument;
	let goblinToken: TokenDocument;
	let choices: Array<{ label: string; spells: string[] }>;

	beforeAll(async () => {
		hero = (await buildCharacter({
			name: `${TEST_PREFIX} Red Dragon`,
			className: 'Shadowmancer',
			subclassName: 'Pact of the Red Dragon',
			level: 6,
		})) as Hero;
		await settle();
		choices = await levelUpThroughSheet(hero, [
			t('NIMBLE.spellGrants.selectSpellAriaLabel', { spellName: 'Kindle' }),
		]);
		heroToken = await placeHero(hero, 4, 4);
		({ token: goblinToken } = await placeGoblin('Burn Goblin', 6, 4));
		await settle(500);
	}, 180_000);

	afterAll(async () => {
		await hero?.sheet.close();
	});

	test('the level-up window offers 1 Fire Utility Spell, and the pick is a plain spell', () => {
		const pick = choices.find((choice) => choice.label.includes("We'll ALL Burn!"));

		expect(pick, 'the spell choice of the feature').toBeTruthy();
		expect([...new Set(pick!.spells)].sort()).toEqual(['Fire Step', 'Firebrand', 'Kindle']);
		expect(itemNamed(hero, 'Kindle'), 'the picked Fire Utility Spell').toBeTruthy();
		expect(linkOf(itemNamed(hero, 'Kindle'))).toBeUndefined();
	});

	test('level 7 gives Pyroclasm above the unlocked tier as a Granted Spell from the feature', () => {
		const feature = itemNamed(hero, "We'll ALL Burn!", 'feature');

		expect(hero.levels.character).toBe(7);
		expect(hero.system.resources.highestUnlockedSpellTier).toBe(3);
		expect(linkOf(itemNamed(hero, 'Pyroclasm'))).toEqual({
			item: feature!.id,
			rule: 'well-all-burn-pyroclasm',
			stays: true,
		});
	});

	test('Pyroclasm casts with no Pilfered Power, and the card targets the caster too, with advantage on their save', async () => {
		const powerBefore = pilferedPower(hero);
		await targetToken(goblinToken);

		const { card, spendButtons } = await castFromRow(hero, itemNamed(hero, 'Pyroclasm')!);

		expect(spendButtons).toEqual([{ label: "We'll ALL Burn!", pressed: true }]);
		expect(pilferedPower(hero)).toBe(powerBefore);
		const targets = (card.system as unknown as { targets: string[] }).targets;
		expect(targets).toEqual(expect.arrayContaining([goblinToken.uuid, heroToken.uuid]));
		expect(card.flags[game.system.id]?.casterSave).toEqual({
			tokenUuid: heroToken.uuid,
			rollMode: 1,
		});
		expect(messageNode(card.id!)?.textContent).toContain('the caster is in the damage');
	}, 120_000);

	test("the caster's save from the card rolls with advantage, and the goblin's does not", async () => {
		const card = game.messages.contents
			.filter((message) => message.flags[game.system.id]?.casterSave)
			.at(-1)!;
		const rollSave = async (token: TokenDocument) => {
			canvas.tokens!.releaseAll();
			(token.object as Token).control({ releaseOthers: true });
			const before = messageIds();
			const button = [
				...(messageNode(card.id!)?.querySelectorAll<HTMLButtonElement>('button') ?? []),
			].find(
				(each) =>
					each.getAttribute('aria-label') === t('NIMBLE.prompts.rollSavingThrow') ||
					each.getAttribute('data-tooltip') === 'NIMBLE.prompts.rollSavingThrow',
			);
			expect(button, 'the Roll Save button on the card').toBeTruthy();
			button!.click();
			const dialog = () =>
				[...foundry.applications.instances.values()].find(
					(app) =>
						!!(app as { element?: HTMLElement }).element?.querySelector('.foot .btn.primary'),
				) as { element: HTMLElement } | undefined;
			await waitFor(() => newMessages(before).length > 0 || !!dialog(), 'the save roll');
			if (!newMessages(before).length) {
				dialog()!.element.querySelector<HTMLButtonElement>('.foot .btn.primary')!.click();
				await waitFor(() => newMessages(before).length > 0, 'the save card');
			}
			await settle(800);
			return newMessages(before)[0]!.rolls[0]!.formula;
		};

		expect(await rollSave(heroToken)).toMatch(/2d20kh/);
		expect(await rollSave(goblinToken)).not.toMatch(/kh|kl/);
		canvas.tokens!.releaseAll();
	}, 120_000);
});

describe('Shadowfrost', () => {
	let hero: Hero;

	beforeAll(async () => {
		hero = (await buildCharacter({
			name: `${TEST_PREFIX} Abyssal Depths`,
			className: 'Shadowmancer',
			subclassName: 'Pact of the Abyssal Depths',
			level: 6,
		})) as Hero;
		// The builder leaves out the subclass features below 7. The level up gives their Ice spells.
		await importPackItem(
			hero as never,
			'nimble-class-features',
			(entry) => entry.name === 'Master of Nightfrost',
		);
		await importPackItem(hero as never, 'nimble-spells', (entry) => entry.name === 'Shadow Blast');
		await importPackItem(hero as never, 'nimble-spells', (entry) => entry.name === 'Ice Lance');
		await settle();
		await levelUpThroughSheet(hero);
		await placeHero(hero, 4, 8);
		await settle(500);
	}, 180_000);

	afterAll(async () => {
		await hero?.sheet.close();
	});

	test('level 7 gives Rimeblades above the unlocked tier from the feature, and Cryosleep from the Ice school', () => {
		const feature = itemNamed(hero, 'Shadowfrost', 'feature');

		expect(hero.system.resources.highestUnlockedSpellTier).toBe(3);
		expect(linkOf(itemNamed(hero, 'Rimeblades'))).toEqual({
			item: feature!.id,
			rule: 'shadowfrost-rimeblades',
			stays: true,
		});
		expect(itemNamed(hero, 'Cryosleep'), 'the level up gave the tier 3 Ice spells').toBeTruthy();
		expect(linkOf(itemNamed(hero, 'Cryosleep'))).toBeUndefined();
	});

	test('Rimeblades casts for 10 temp HP, its only Spend, and no Pilfered Power', async () => {
		await hero.update({ 'system.attributes.hp.temp': 12 });
		const powerBefore = pilferedPower(hero);

		const { spendButtons } = await castFromRow(hero, itemNamed(hero, 'Rimeblades')!);

		expect(spendButtons).toEqual([{ label: '10 temp HP (Shadowfrost)', pressed: true }]);
		expect(hero.system.attributes.hp.temp).toBe(2);
		expect(pilferedPower(hero)).toBe(powerBefore);
	}, 120_000);

	test('Cryosleep keeps Pilfered Power, with the temp HP as a choice', async () => {
		await hero.update({ 'system.attributes.hp.temp': 12 });
		const powerBefore = pilferedPower(hero)!;

		const { spendButtons } = await castFromRow(hero, itemNamed(hero, 'Cryosleep')!);

		expect(spendButtons).toEqual([
			{ label: expect.stringContaining('Pilfered Power'), pressed: true },
			{ label: '10 temp HP (Shadowfrost)', pressed: false },
		]);
		expect(pilferedPower(hero)).toBe(powerBefore - 1);
	}, 120_000);

	/** Casts the attack at the goblin until it does not miss, then applies its damage from the card. */
	async function hitAndApply(spell: string, goblinToken: TokenDocument) {
		await targetToken(goblinToken);
		for (let attempt = 0; attempt < 6; attempt += 1) {
			const { card } = await castFromRow(hero, itemNamed(hero, spell)!);
			if ((card.system as { isMiss?: boolean }).isMiss) continue;
			const apply = () =>
				messageNode(card.id!)?.querySelector<HTMLButtonElement>('.nimble-button--apply-damage') ??
				null;
			await waitFor(() => apply() !== null, `the Apply Damage button of ${spell}`);
			apply()!.click();
			await settle(1500);
			return card;
		}
		throw new Error(`${spell} missed 6 times`);
	}

	test('a Shadow Blast hit Slows the target, and an Ice Lance hit by the same hero does not', async () => {
		const blasted = await placeGoblin('Blasted Goblin', 6, 8);
		const lanced = await placeGoblin('Lanced Goblin', 6, 10);

		await hitAndApply('Shadow Blast', blasted.token);
		await waitFor(() => blasted.goblin.statuses.has('slowed'), 'the Shadow Blast target Slowed');

		await hitAndApply('Ice Lance', lanced.token);
		expect(lanced.goblin.statuses.has('slowed')).toBe(false);
	}, 180_000);
});

describe('Firebrand', () => {
	let hero: Hero;
	let combat: Combat | undefined;

	beforeAll(async () => {
		hero = (await buildCharacter({
			name: `${TEST_PREFIX} Spellblade`,
			className: 'Commander',
			level: 2,
			abilities: { intelligence: 3 },
		})) as Hero;
		await settle();
		await levelUpThroughSheet(hero, [
			t('NIMBLE.subclassSelection.selectSubclassAriaLabel', { subclassName: 'Spellblade' }),
		]);
		// The Spellblade's chosen spells (Arcane Command, Deep Knowledge).
		await importPackItem(hero as never, 'nimble-spells', (entry) => entry.name === 'Ignite');
		await importPackItem(hero as never, 'nimble-spells', (entry) => entry.name === 'Cryosleep');
		await settle(500);
	}, 180_000);

	afterAll(async () => {
		await hero?.sheet.close();
		await combat?.delete().catch(() => {});
	});

	test('level 3 gives Enchant Weapon from the feature, above the unlocked tier', () => {
		const feature = itemNamed(hero, 'Firebrand', 'feature');

		expect(hero.levels.character).toBe(3);
		expect(hero.system.resources.highestUnlockedSpellTier).toBe(0);
		expect(linkOf(itemNamed(hero, 'Enchant Weapon'))).toEqual({
			item: feature!.id,
			rule: 'firebrand-enchant-weapon',
			stays: true,
		});
	});

	test('Initiative casts Enchant Weapon for free, with an upcast up to the highest chosen spell tier and no higher', async () => {
		const heroToken = await placeHero(hero, 4, 12);
		combat = (await Combat.create({ active: true, scene: scene.id } as Combat.CreateData))!;
		await combat.createEmbeddedDocuments('Combatant', [
			{ actorId: hero.id, tokenId: heroToken.id, sceneId: scene.id, type: 'character' },
		] as Combatant.CreateData[]);
		await settle(400);
		await hero.sheet.render({ force: true });
		await waitFor(() => !!hero.sheet.element?.querySelector('aside.rail'), 'the sheet rail');
		await settle(300);

		const initiative = [
			...hero.sheet.element.querySelectorAll<HTMLButtonElement>('aside.rail button'),
		].find((button) => button.textContent?.trim().startsWith(t('NIMBLE.prompts.rollInitiative')));
		expect(initiative, 'the Roll Initiative button on the rail').toBeTruthy();
		initiative!.click();
		const initiativeWindow = () =>
			[...foundry.applications.instances.values()].find(
				(app) =>
					String((app as { title?: string }).title ?? '').includes(hero.name!) &&
					!!(app as { element?: HTMLElement }).element?.querySelector('.foot .btn.primary'),
			) as { element: HTMLElement } | undefined;
		await waitFor(() => !!initiativeWindow(), 'the initiative roll window');
		initiativeWindow()!.element.querySelector<HTMLButtonElement>('.foot .btn.primary')!.click();

		await waitFor(() => hero.system.resources.mana.current === 3, 'the combat mana grant');
		await waitFor(
			() => !!rollWindowRoot()?.textContent?.includes('Enchant Weapon'),
			'the free cast window of Enchant Weapon',
			{ timeout: 15_000 },
		);
		await settle(500);
		const root = rollWindowRoot()!;
		const tierGroup = root.querySelector<HTMLElement>(
			`.tiers[aria-label="${CSS.escape(t('NIMBLE.rollWindow.castAtTier'))}"]`,
		);
		const tiers = [...(tierGroup?.querySelectorAll<HTMLButtonElement>('button') ?? [])].map(
			(button) => button.textContent?.trim(),
		);
		expect(tiers).toEqual(['2', '3']);

		const tierThree = [...tierGroup!.querySelectorAll<HTMLButtonElement>('button')][1]!;
		tierThree.click();
		await waitFor(() => tierThree.getAttribute('aria-pressed') === 'true', 'tier 3 to be chosen');
		root.querySelector<HTMLButtonElement>('.foot button:last-of-type')!.click();
		// The free use is an Inline Use on the Initiative card, with no card of its own.
		const enchantWeapon = () =>
			game.messages.contents
				.flatMap((message) =>
					Object.values(
						(message.flags[game.system.id]?.inlineUses ?? {}) as Record<
							string,
							{ system?: { spellName?: string; upcast?: Record<string, unknown> } }
						>,
					),
				)
				.find((use) => use.system?.spellName === 'Enchant Weapon');
		await waitFor(() => !!enchantWeapon(), 'the Enchant Weapon Inline Use', { timeout: 20_000 });
		await settle(1000);

		expect(enchantWeapon()!.system!.upcast).toMatchObject({
			isUpcast: true,
			manaSpent: 3,
			upcastSteps: 1,
		});
		expect(hero.system.resources.mana.current).toBe(2);
	}, 120_000);
});
