/**
 * Live tests for the pack Wand of Fly. Each cast starts from the Fly row on the Spells tab, and the
 * Arcana check and the cast window are answered with their own buttons. The charges are typed on the
 * wand's Inventory row in edit mode. Document calls set up the heroes and the dice, and read the
 * results.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { buildCharacter, type CharacterActor } from './builders/buildCharacter.ts';
import {
	createViewedTestScene,
	getAutomationToggle,
	importPackItem,
	placeToken,
	purgeTestDocuments,
	setAutomationToggle,
	settle,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Wands';
const RESOURCE_SPENDING_SETTING = 'automation.resourceSpending';
let resourceSpendingBefore: boolean | null = null;
const randomUniformBefore = CONFIG.Dice.randomUniform;

const t = (key: string, data?: Record<string, string>) =>
	data ? game.i18n.format(key, data) : game.i18n.localize(key);

interface TestItem {
	id: string;
	name: string;
	type: string;
	flags: Record<string, Record<string, unknown>> & {
		nimble?: {
			grantedSpell?: { item: string; rule: string };
			chargePools?: Record<string, { current: number; max: number }>;
		};
	};
}

interface Hero extends CharacterActor {
	items: { get(id: string): TestItem | undefined; contents: TestItem[] };
	system: CharacterActor['system'] & {
		resources: { mana: { current: number; max: number } };
		proficiencies: { weapons: string[] };
	};
	deleteEmbeddedDocuments(type: 'Item', ids: string[]): Promise<unknown>;
	sheet: {
		element: HTMLElement;
		rendered: boolean;
		render(options: object): Promise<unknown>;
		close(): Promise<unknown>;
	};
}

const POOL = 'wand-of-fly-charges';

async function giveWand(hero: Hero, name: string): Promise<{ wand: TestItem; spell: TestItem }> {
	const wand = (await importPackItem(
		hero as never,
		'nimble-magic-items',
		(entry) => entry.name === name,
	)) as unknown as TestItem;
	const spellOf = () =>
		hero.items.contents.find(
			(item) => item.type === 'spell' && item.flags.nimble?.grantedSpell?.item === wand.id,
		);
	await waitFor(() => !!spellOf(), `the spell of ${name}`);
	await settle(300);
	return { wand, spell: spellOf()! };
}

async function giveWandOfFly(hero: Hero): Promise<{ wand: TestItem; fly: TestItem }> {
	const { wand, spell } = await giveWand(hero, 'Wand of Fly');
	return { wand, fly: spell };
}

const chargesOf = (hero: Hero, wand: TestItem, pool = POOL) =>
	hero.items.get(wand.id)?.flags.nimble?.chargePools?.[pool]?.current;

const rowOf = (sheet: HTMLElement, id: string) =>
	sheet.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`);

const buttonNamed = (root: ParentNode, name: string) =>
	[...root.querySelectorAll<HTMLButtonElement>('button')].find(
		(button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name,
	);

const lastWindow = (title = '') =>
	[...document.querySelectorAll<HTMLElement>('.application.nimble-roll-window')]
		.filter((each) => each.querySelector('.window-title')?.textContent?.includes(title))
		.at(-1) ?? null;

async function openTab(hero: Hero, key: string): Promise<HTMLElement> {
	await hero.sheet.render({ force: true, position: { width: 760, height: 900 } });
	await waitFor(() => hero.sheet.rendered && !!hero.sheet.element, 'the hero sheet');
	await settle(300);
	const sheet = hero.sheet.element;
	const name = t(`NIMBLE.actorSheet.hero.tabs.${key}`);
	[...sheet.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
		.find((each) =>
			(each.getAttribute('aria-label') || each.textContent || '').trim().startsWith(name),
		)!
		.click();
	await settle(300);
	return sheet;
}

/** Clicks the use button of the spell's row on the Spells tab. */
async function clickSpellRow(hero: Hero, spell: TestItem): Promise<void> {
	const sheet = await openTab(hero, 'spells');
	await waitFor(() => !!rowOf(sheet, spell.id), `the ${spell.name} row`);
	rowOf(sheet, spell.id)!.querySelector<HTMLButtonElement>('button.use, button.main')!.click();
}

/** Clicks the main button of the foot of the window with this title: Roll, or Cast Spell. */
async function answerWindow(title: string): Promise<void> {
	await waitFor(() => !!lastWindow(title), `the ${title} window`, { timeout: 15_000 });
	await settle(400);
	lastWindow(title)!
		.querySelector<HTMLButtonElement>('.foot button.primary, .foot button:last-of-type')!
		.click();
}

/** Types the wand's charges on its Inventory row, in edit mode. */
async function typeCharges(hero: Hero, wand: TestItem, value: number): Promise<void> {
	const sheet = await openTab(hero, 'inventory');
	const edit = t('NIMBLE.actorSheet.hero.rail.edit');
	buttonNamed(sheet, edit)!.click();
	await settle(300);
	const label = t('NIMBLE.actorSheet.shared.usesOf', { pool: 'Charges', name: wand.name });
	const field = rowOf(sheet, wand.id)!.querySelector<HTMLInputElement>(
		`input[aria-label="${CSS.escape(label)}"]`,
	)!;
	field.focus();
	field.value = String(value);
	field.dispatchEvent(new Event('input', { bubbles: true }));
	field.dispatchEvent(new FocusEvent('blur'));
	await waitFor(() => chargesOf(hero, wand) === value, `${value} charges on the wand`);
	buttonNamed(sheet, edit)!.click();
	await settle(300);
}

/** The d20s roll this face until the test ends. */
async function fixD20(face: number): Promise<void> {
	for (const value of [(face - 0.5) / 20, (20.5 - face) / 20]) {
		CONFIG.Dice.randomUniform = () => value;
		if ((await new Roll('1d20').evaluate()).total === face) return;
	}
	throw new Error(`the d20 cannot be set to ${face}`);
}

const newMessages = (before: Set<string>) =>
	game.messages.contents.filter((message) => !before.has(message.id!));
const messageIds = () => new Set(game.messages.contents.map((message) => message.id!));
const castCardOf = (before: Set<string>, spell: TestItem) =>
	newMessages(before).find(
		(message) => (message.flags as Record<string, any>).nimble?.itemId === spell.id,
	);
const checkCard = (before: Set<string>, key: string, dc = '13') =>
	newMessages(before).find((message) => String(message.content).includes(t(key, { dc })));

/** Runs `run` while the hero is the only combatant of a started combat, with 3 actions. */
async function inCombat(hero: Hero, run: (actionsLeft: () => unknown) => Promise<void>) {
	const trackingBefore = getAutomationToggle('automation.actionTracking');
	await setAutomationToggle('automation.actionTracking', true);
	const scene = await createViewedTestScene(`${TEST_PREFIX} Scene`);
	const token = await placeToken(scene, {
		name: hero.name!,
		actor: hero as never,
		gx: 5,
		gy: 5,
		disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		actorLink: true,
	});
	const combat = (await Combat.create({
		scene: scene.id,
		active: true,
	} as never)) as unknown as Combat;
	const [combatant] = await combat.createEmbeddedDocuments('Combatant', [
		{ tokenId: token.id, sceneId: scene.id, actorId: hero.id, initiative: 10 },
	] as never);
	await combat.startCombat();
	await settle(1000);
	await combatant!.update({ 'system.actions.base.current': 3 } as never);
	try {
		await run(() =>
			foundry.utils.getProperty(
				combat.combatants.get(combatant!.id!)!,
				'system.actions.base.current',
			),
		);
	} finally {
		await combat.delete();
		await scene.delete();
		await setAutomationToggle('automation.actionTracking', trackingBefore);
	}
}

beforeAll(async () => {
	await purgeTestDocuments(TEST_PREFIX);
	resourceSpendingBefore = getAutomationToggle(RESOURCE_SPENDING_SETTING);
	await setAutomationToggle(RESOURCE_SPENDING_SETTING, true);
});

afterEach(async () => {
	CONFIG.Dice.randomUniform = randomUniformBefore;
	for (const app of [...foundry.applications.instances.values()]) {
		if ((app as { element?: HTMLElement }).element?.classList.contains('nimble-roll-window')) {
			await (app as { close(): Promise<unknown> }).close();
		}
	}
});

afterAll(async () => {
	await purgeTestDocuments(TEST_PREFIX);
	if (resourceSpendingBefore !== null) {
		await setAutomationToggle(RESOURCE_SPENDING_SETTING, resourceSpendingBefore);
	}
});

describe('a Mage with the Wands proficiency', () => {
	let mage: Hero;
	let wand: TestItem;
	let fly: TestItem;

	beforeAll(async () => {
		mage = (await buildCharacter({
			name: `${TEST_PREFIX} Mage`,
			className: 'Mage',
			level: 1,
		})) as Hero;
		({ wand, fly } = await giveWandOfFly(mage));
	}, 120_000);

	afterAll(async () => {
		await mage.sheet.close();
	});

	test('the wand shows its 2 charges, and the Fly row names the wand', async () => {
		expect(mage.system.proficiencies.weapons).toContain('Wands');
		expect(chargesOf(mage, wand)).toBe(2);
		const sheet = await openTab(mage, 'spells');
		expect(rowOf(sheet, fly.id)?.textContent).toContain('Wand of Fly');
	}, 60_000);

	test('casts Fly with no check and no mana, and spends 1 charge', async () => {
		const mana = mage.system.resources.mana.current;
		const before = messageIds();

		await clickSpellRow(mage, fly);
		await answerWindow('Activate Fly');
		await waitFor(() => !!castCardOf(before, fly), 'the Fly card', { timeout: 20_000 });
		await settle(500);

		expect(checkCard(before, 'NIMBLE.wandCheck.passed')).toBeUndefined();
		expect(checkCard(before, 'NIMBLE.wandCheck.failed')).toBeUndefined();
		expect(mage.system.resources.mana.current).toBe(mana);
		expect(chargesOf(mage, wand)).toBe(1);
	}, 60_000);

	test('at 0 charges the cast is refused, and the wand stays', async () => {
		await typeCharges(mage, wand, 0);
		const before = messageIds();

		await clickSpellRow(mage, fly);
		await settle(1500);

		expect(lastWindow()).toBeNull();
		expect(newMessages(before)).toHaveLength(0);
		expect(mage.items.get(wand.id)).toBeTruthy();
		expect(mage.items.get(fly.id)).toBeTruthy();
	}, 60_000);

	test('typed back to 2 charges by hand, the wand casts again', async () => {
		await typeCharges(mage, wand, 2);
		const before = messageIds();

		await clickSpellRow(mage, fly);
		await answerWindow('Activate Fly');
		await waitFor(() => !!castCardOf(before, fly), 'the Fly card', { timeout: 20_000 });
		await settle(500);

		expect(chargesOf(mage, wand)).toBe(1);
	}, 60_000);

	test("the GM's off toggle on the wand's grant takes the Fly row away, and on gives it back", async () => {
		const item = mage.items.get(wand.id) as unknown as Item & { sheet: Hero['sheet'] };
		await item.sheet.render({ force: true });
		await waitFor(() => item.sheet.rendered && !!item.sheet.element, 'the wand sheet');
		[...item.sheet.element.querySelectorAll<HTMLElement>('[data-tab], [role="tab"], a, button')]
			.find(
				(each) => (each.getAttribute('aria-label') ?? each.textContent ?? '').trim() === 'Rules',
			)!
			.click();
		const open = t('NIMBLE.rulesBuilder.openRulesBuilder');
		await waitFor(() => !!buttonNamed(item.sheet.element, open), open);
		buttonNamed(item.sheet.element, open)!.click();
		const builder = () =>
			[...foundry.applications.instances.values()].find((app) =>
				String((app as { title?: string }).title ?? '').startsWith(`${wand.name}: `),
			) as unknown as Hero['sheet'] | undefined;
		const grantCard = () =>
			[...(builder()?.element?.querySelectorAll<HTMLElement>('.nimble-rule-card') ?? [])].find(
				(card) =>
					card.querySelector('.nimble-rule-card__type')?.textContent?.trim() ===
					t('NIMBLE.ruleTypes.grantSpells'),
			);
		await waitFor(() => !!grantCard(), 'the Grant Spells rule card');
		const flyRows = () =>
			mage.items.contents.filter(
				(each) => each.type === 'spell' && each.flags.nimble?.grantedSpell?.item === wand.id,
			);

		buttonNamed(grantCard()!, t('NIMBLE.rulesBuilder.disableRule'))!.click();
		await waitFor(() => flyRows().length === 0, 'the Fly row to leave');
		buttonNamed(grantCard()!, t('NIMBLE.rulesBuilder.enableRule'))!.click();
		await waitFor(() => flyRows().length === 1, 'the Fly row to come back');
		fly = flyRows()[0]!;

		await builder()!.close();
		await item.sheet.close();
	}, 60_000);
});

describe('a Mage with two Wands of Fly', () => {
	test('each wand keeps and spends its own charges', async () => {
		const mage = (await buildCharacter({
			name: `${TEST_PREFIX} Two Wands`,
			className: 'Mage',
			level: 1,
		})) as Hero;
		const first = await giveWandOfFly(mage);
		const second = await giveWandOfFly(mage);
		expect(first.fly.id).not.toBe(second.fly.id);
		expect(chargesOf(mage, first.wand)).toBe(2);
		expect(chargesOf(mage, second.wand)).toBe(2);

		const before = messageIds();
		await clickSpellRow(mage, first.fly);
		await answerWindow('Activate Fly');
		await waitFor(() => !!castCardOf(before, first.fly), 'the Fly card', { timeout: 20_000 });
		await settle(800);

		expect(chargesOf(mage, first.wand)).toBe(1);
		expect(chargesOf(mage, second.wand)).toBe(2);
		await mage.sheet.close();
	}, 90_000);
});

describe('a Mage with a Wand of Firestep', () => {
	test("casts Fire Step with the wand's 1 action, not the spell's 1 minute", async () => {
		const mage = (await buildCharacter({
			name: `${TEST_PREFIX} Firestep Mage`,
			className: 'Mage',
			level: 1,
		})) as Hero;
		await inCombat(mage, async (actionsLeft) => {
			const { wand, spell } = await giveWand(mage, 'Wand of Firestep');
			const before = messageIds();

			await clickSpellRow(mage, spell);
			await answerWindow('Fire Step');
			await waitFor(() => !!castCardOf(before, spell), 'the Fire Step card', { timeout: 20_000 });
			await waitFor(() => actionsLeft() === 2, 'the action to be spent', { timeout: 15_000 });
			await settle(800);

			expect(actionsLeft()).toBe(2);
			expect(chargesOf(mage, wand, 'wand-of-firestep-charges')).toBe(2);
		});
		await mage.sheet.close();
	}, 120_000);
});

describe('a Berserker without the Wands proficiency', () => {
	let berserker: Hero;

	beforeAll(async () => {
		berserker = (await buildCharacter({
			name: `${TEST_PREFIX} Berserker`,
			className: 'Berserker',
			level: 1,
		})) as Hero;
	}, 120_000);

	afterAll(async () => {
		await berserker.sheet.close();
	});

	test('a passed DC 13 Arcana check casts Fly, and spends 1 charge', async () => {
		expect(berserker.system.proficiencies.weapons).not.toContain('Wands');
		const { wand, fly } = await giveWandOfFly(berserker);
		const before = messageIds();
		await fixD20(20);

		await clickSpellRow(berserker, fly);
		await answerWindow('Activate Fly');
		await answerWindow('Arcana');
		await waitFor(() => !!checkCard(before, 'NIMBLE.wandCheck.passed'), 'the passed check card');
		await waitFor(() => !!castCardOf(before, fly), 'the Fly card', { timeout: 20_000 });
		await settle(500);

		expect(chargesOf(berserker, wand)).toBe(1);
		await berserker.deleteEmbeddedDocuments('Item', [wand.id]);
	}, 90_000);

	test('a failed Arcana check in combat casts nothing, and spends the charge and the action', async () => {
		await inCombat(berserker, async (actionsLeft) => {
			const { wand, fly } = await giveWandOfFly(berserker);
			const before = messageIds();
			await fixD20(1);

			await clickSpellRow(berserker, fly);
			await answerWindow('Activate Fly');
			await answerWindow('Arcana');
			await waitFor(() => !!checkCard(before, 'NIMBLE.wandCheck.failed'), 'the failed check card');
			await waitFor(() => chargesOf(berserker, wand) === 1, 'the charge to be spent', {
				timeout: 15_000,
			});
			await waitFor(() => actionsLeft() === 2, 'the action to be spent', { timeout: 15_000 });
			await settle(1000);

			expect(castCardOf(before, fly)).toBeUndefined();
			expect(chargesOf(berserker, wand)).toBe(1);
			expect(actionsLeft()).toBe(2);
		});
	}, 120_000);

	test('a failed Arcana check of a damage spell is no attack of the turn', async () => {
		await inCombat(berserker, async (actionsLeft) => {
			const { wand, spell } = await giveWand(berserker, 'Wand of Glacier Strike');
			const attacks = () =>
				(
					game.combat?.combatant?.getFlag(game.system.id as never, 'attacksThisTurn' as never) as
						| { count?: number }
						| undefined
				)?.count ?? 0;
			const before = messageIds();
			await fixD20(1);

			await clickSpellRow(berserker, spell);
			await answerWindow('Activate Glacier Strike');
			await answerWindow('Arcana');
			await waitFor(
				() => !!checkCard(before, 'NIMBLE.wandCheck.failed', '18'),
				'the failed check card',
			);
			await waitFor(() => actionsLeft() === 0, 'the 3 actions to be spent', { timeout: 15_000 });
			await settle(1000);

			expect(castCardOf(before, spell)).toBeUndefined();
			expect(chargesOf(berserker, wand, 'wand-of-glacier-strike-charges')).toBe(0);
			expect(attacks()).toBe(0);
		});
	}, 120_000);
});
