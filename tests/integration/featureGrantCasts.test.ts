/**
 * Live tests for Firebrand, We'll ALL Burn! and Shadowfrost, each cast on a real hero. The heroes level
 * up through the sheet's Level Up button and the level-up window, as a player does, and cast from
 * the Spells tab row and the real cast window. Firebrand casts from a real Initiative roll on the
 * sheet rail. Saves and damage go through the card buttons. Document calls set up the heroes, the
 * scene and the chosen spells, and read the results.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	buildCharacter,
	type CharacterActor,
	levelCharacterTo,
} from './builders/buildCharacter.ts';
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
	let choices: Array<{ label: string; spells: string[] }>;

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
		choices = await levelUpThroughSheet(hero, [
			t('NIMBLE.spellGrants.selectSpellAriaLabel', { spellName: 'Chillcraft' }),
		]);
		await placeHero(hero, 4, 8);
		await settle(500);
	}, 180_000);

	afterAll(async () => {
		await hero?.sheet.close();
	});

	test('the level-up window offers 1 Ice Utility Spell, and the pick is a plain spell', () => {
		const pick = choices.find((choice) => choice.label.includes('Shadowfrost'));

		expect(pick, 'the spell choice of the feature').toBeTruthy();
		expect([...new Set(pick!.spells)].sort()).toEqual(['Chillcraft', 'Ice Disk', 'Wintry Scrying']);
		expect(itemNamed(hero, 'Chillcraft'), 'the picked Ice Utility Spell').toBeTruthy();
		expect(linkOf(itemNamed(hero, 'Chillcraft'))).toBeUndefined();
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
	let heroToken: TokenDocument;
	let combat: Combat | undefined;

	const tierLabel = t('NIMBLE.rollWindow.castAtTier');

	/** The Inline Uses of Enchant Weapon on the cards posted after `before`. */
	const enchantWeaponUses = (before: Set<string>) =>
		newMessages(before)
			.flatMap((message) =>
				Object.values(
					(message.flags[game.system.id]?.inlineUses ?? {}) as Record<
						string,
						{ system?: { spellName?: string; upcast?: Record<string, unknown> } }
					>,
				),
			)
			.filter((use) => use.system?.spellName === 'Enchant Weapon');

	/**
	 * Starts a combat, rolls Initiative from the sheet rail, and waits for the free cast window of
	 * Enchant Weapon. Returns the window and the tiers it offers.
	 */
	async function rollInitiative() {
		await combat?.delete().catch(() => {});
		await settle(500);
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
		const before = messageIds();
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
		const tierButtons = [
			...root.querySelectorAll<HTMLButtonElement>(
				`.tiers[aria-label="${CSS.escape(tierLabel)}"] button`,
			),
		];
		return {
			root,
			before,
			tierButtons,
			tiers: tierButtons.map((button) => button.textContent?.trim()),
		};
	}

	/** Casts from the open free cast window and returns the Inline Use it puts on the Initiative card. */
	async function castFree(root: HTMLElement, before: Set<string>) {
		root.querySelector<HTMLButtonElement>('.foot button:last-of-type')!.click();
		await waitFor(() => enchantWeaponUses(before).length > 0, 'the Enchant Weapon Inline Use', {
			timeout: 20_000,
		});
		await settle(1000);
		return enchantWeaponUses(before)[0]!;
	}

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
		// The Spellblade's Deep Knowledge (1) pick: a tier 1 spell, added by hand.
		await importPackItem(hero as never, 'nimble-spells', (entry) => entry.name === 'Ignite');
		heroToken = await placeHero(hero, 4, 12);
		await settle(500);
	}, 180_000);

	afterAll(async () => {
		await hero?.sheet.close();
		await combat?.delete().catch(() => {});
	});

	test('level 3 unlocks tier 1 from Deep Knowledge, and gives Enchant Weapon from Firebrand', () => {
		const feature = itemNamed(hero, 'Firebrand', 'feature');

		expect(hero.levels.character).toBe(3);
		expect(hero.system.resources.highestUnlockedSpellTier).toBe(1);
		expect(linkOf(itemNamed(hero, 'Enchant Weapon'))).toEqual({
			item: feature!.id,
			rule: 'firebrand-enchant-weapon',
			stays: true,
		});
	});

	test('at level 3, Initiative casts Enchant Weapon (tier 2) for free, with no upcast', async () => {
		const { root, before, tiers } = await rollInitiative();

		expect(tiers.filter((tier) => tier !== '2')).toEqual([]);
		const use = await castFree(root, before);

		expect(use.system?.upcast?.isUpcast ?? false).toBe(false);
		expect(hero.system.resources.mana.current).toBe(3);
	}, 120_000);

	test('at level 3, the tier 1 spell the Spellblade picked casts with no GM override', async () => {
		const { card } = await castFromRow(hero, itemNamed(hero, 'Ignite')!);

		expect((card.system as unknown as { spellName: string }).spellName).toBe('Ignite');
		expect(hero.system.resources.mana.current).toBe(2);
	}, 120_000);

	test('at level 3, a cast of Enchant Weapon for mana from its row is refused', async () => {
		const warnings: string[] = [];
		const notifications = ui.notifications as unknown as { warn(text: string): unknown };
		const warn = notifications.warn;
		notifications.warn = (text: string) => {
			warnings.push(text);
			return warn.call(notifications, text);
		};
		const before = messageIds();
		try {
			(await spellRow(hero, itemNamed(hero, 'Enchant Weapon')!))
				.querySelector<HTMLButtonElement>('button.use, button.main')!
				.click();
			await waitFor(() => warnings.length > 0, 'the warning of the refused cast');
		} finally {
			notifications.warn = warn;
		}
		await settle(500);

		expect(warnings).toEqual([
			t('NIMBLE.spells.spellUpcastDialog.warnings.aboveUnlockedTier', { maxTier: '1' }),
		]);
		expect(rollWindowRoot()).toBeFalsy();
		expect(newMessages(before)).toEqual([]);
		expect(hero.system.resources.mana.current).toBe(2);
	}, 60_000);

	test('at level 7, with tier 2 unlocked, Enchant Weapon casts for mana from its row', async () => {
		await combat?.delete().catch(() => {});
		combat = undefined;
		await levelCharacterTo(hero, 7);
		await settle(800);
		expect(hero.system.resources.highestUnlockedSpellTier).toBe(2);
		const { root } = await rollInitiative();
		root.querySelector<HTMLButtonElement>('.foot button:first-of-type')!.click();
		await waitFor(() => !rollWindowRoot(), 'the free cast window to close');
		await settle(500);

		const { card } = await castFromRow(hero, itemNamed(hero, 'Enchant Weapon')!);

		expect((card.system as unknown as { spellName: string }).spellName).toBe('Enchant Weapon');
		expect(hero.system.resources.mana.current).toBe(1);
	}, 180_000);

	test('at level 11, Initiative casts Enchant Weapon with an upcast up to tier 3 and no higher', async () => {
		await combat?.delete().catch(() => {});
		combat = undefined;
		await levelCharacterTo(hero, 11);
		await settle(800);
		expect(hero.system.resources.highestUnlockedSpellTier).toBe(3);

		const { root, before, tiers, tierButtons } = await rollInitiative();

		expect(tiers).toEqual(['2', '3']);
		const tierThree = tierButtons[1]!;
		tierThree.click();
		await waitFor(() => tierThree.getAttribute('aria-pressed') === 'true', 'tier 3 to be chosen');
		const use = await castFree(root, before);

		expect(use.system?.upcast).toMatchObject({ isUpcast: true, manaSpent: 3, upcastSteps: 1 });
		expect(hero.system.resources.mana.current).toBe(2);
	}, 180_000);
});
