/**
 * Opportunistic Snark, Vengeful Blast and the 1/turn limit of Shadow Blast from the pack, on live
 * Foundry V14, with real tokens.
 *
 * The goblin's and the fighter's attacks are made through the API with a fixed Primary Die (test
 * setup: they make the miss and the kill). The Apply Damage button, the free use button, the spell
 * row, the hotbar macro and the cast window are real clicks. The API reads the cards and the actions
 * after.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	attackFeatureData,
	clearTargets,
	createCombatWith,
	createViewedTestScene,
	getRuleAutomationEnabled,
	messageNode,
	placeToken,
	purgeTestDocuments,
	realClick,
	setRuleAutomationEnabled,
	settle,
	targetToken,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 OtherCreature';
const LONG = 120_000;

const PACK_IDS = {
	opportunisticSnark: '6MKHrimUWBWolZaX',
	vengefulBlast: 'smUoANfxnZS95YVz',
	viciousMockery: 'kTJSEElZSzeOMXBO',
	shadowBlast: '9TNPdOXlCcGgxw6r',
	flameDart: 'VEWU8TrhUO8uzW3g',
	songweaver: 'bl92GuARoUMmKVdw',
	shadowmancer: 'xfwQiIupABgyzq3o',
} as const;

interface App {
	constructor: { name: string };
	element: HTMLElement;
	setPosition(position: object): unknown;
	close(): Promise<unknown>;
}

interface CardNode {
	type: string;
	damageMultiplier?: number;
	roll?: { total?: number };
}

interface LiveItem {
	id: string;
	name: string;
	activate(options: Record<string, unknown>): Promise<{ id: string } | null>;
}

interface LiveActor {
	id: string;
	uuid: string;
	name: string;
	type: string;
	items: { getName(name: string): LiveItem | undefined; contents: { name: string }[] };
	system: { attributes: { hp: { value: number } } };
	createEmbeddedDocuments(type: 'Item', data: object[]): Promise<unknown[]>;
	update(changes: object): Promise<unknown>;
	sheet: {
		element: HTMLElement;
		render(options: object): Promise<unknown>;
		setPosition(position: object): unknown;
		close(): Promise<unknown>;
	};
}

type CardEvents = {
	kind: string;
	action?: { kind: string; holderName?: string; state?: string };
}[];

const FRIENDLY = () => CONST.TOKEN_DISPOSITIONS.FRIENDLY;
const HOSTILE = () => CONST.TOKEN_DISPOSITIONS.HOSTILE;

const apps = () => [...foundry.applications.instances.values()] as unknown as App[];
const USE_WINDOWS = /^(ItemActivationConfigDialog|SpellUpcastDialog)$/;

const eventsOf = (cardId: string) =>
	((game.messages.get(cardId)?.flags?.[game.system.id] as { events?: CardEvents } | undefined)
		?.events ?? []) as CardEvents;

const freeUseLinesFor = (cardId: string, holder: string) =>
	eventsOf(cardId).filter(
		({ action }) => action?.kind === 'freeUse' && action.holderName === holder,
	);

const damageNodeOf = (cardId: string) => {
	const effects = (game.messages.get(cardId)?.system as { activation?: { effects?: CardNode[] } })
		?.activation?.effects;
	return effects?.find((node) => node.type === 'damage') ?? null;
};

async function packItem(pack: string, id: string) {
	const document = await game.packs.get(`${game.system.id}.${pack}`)!.getDocument(id);
	const source = (document as Item).toObject() as Record<string, unknown>;
	delete source._id;
	return source;
}

/** A level 4 hero (INT 3, 30 HP) of the class, with these items. */
async function hero(name: string, className: string, items: Record<string, unknown>[]) {
	const actor = (await Actor.create({
		name: `${TEST_PREFIX} ${name}`,
		type: 'character',
		ownership: { default: 3 },
		system: {
			abilities: { intelligence: { baseValue: 3 } },
			attributes: { hp: { value: 30, max: 30, temp: 0 } },
			...(className ? { classData: { levels: Array.from({ length: 4 }, () => className) } } : {}),
		},
	} as never)) as unknown as LiveActor;
	await actor.createEmbeddedDocuments('Item', items);
	return actor;
}

/** A club whose card has Apply Damage on a hit. */
function clubData() {
	const club = attackFeatureData(`${TEST_PREFIX} Club`);
	Object.assign(club.system.activation.effects[0]!, {
		on: {
			hit: [
				{
					id: 'atk-hit',
					type: 'damageOutcome',
					outcome: 'fullDamage',
					parentContext: 'hit',
					parentNode: 'atk',
				},
			],
		},
	});
	return club;
}

async function monster(name: string, type: 'npc' | 'minion', hp: number) {
	const actor = (await Actor.create({
		name: `${TEST_PREFIX} ${name}`,
		type,
		system: { attributes: { hp: { value: hp, max: hp } } },
	})) as unknown as LiveActor;
	await actor.createEmbeddedDocuments('Item', [clubData()]);
	return actor;
}

/** Shows the chat log and gives the card of a message. */
async function shownCard(id: string) {
	const sidebar = ui.sidebar as unknown as {
		expand(): void;
		changeTab(t: string, g: string): void;
	};
	sidebar.expand();
	sidebar.changeTab('chat', 'primary');
	let card: HTMLElement | null = null;
	await waitFor(() => {
		card = messageNode(id);
		return !!card && card.getBoundingClientRect().width > 100;
	}, `the card ${id} in the chat log`);
	card!.scrollIntoView({ block: 'center' });
	await settle(300);
	return card!;
}

/** The token's actor attacks the target with its club and a fixed Primary Die (setup). */
async function attack(
	attacker: TokenDocument,
	target: TokenDocument,
	primaryDieValue: number,
	options: Record<string, unknown> = {},
) {
	await targetToken(target);
	const club = (attacker.actor as unknown as LiveActor).items.getName(`${TEST_PREFIX} Club`)!;
	const card = await club.activate({ fastForward: true, primaryDieValue, ...options });
	await clearTargets();
	await settle(1500);
	return card!.id;
}

interface InlineUse {
	type: string;
	system: { spellName?: string; targets?: string[]; activation?: { effects?: CardNode[] } };
}

type FreeUseLine = CardEvents[number] & { useId?: string };

/** The Inline Use that the holder's free use line made on the card, once it is used. */
function inlineUseOf(cardId: string, holder: string): InlineUse | null {
	const [line] = freeUseLinesFor(cardId, holder) as FreeUseLine[];
	const useId = line?.action?.state === 'used' ? line.useId : undefined;
	const uses = (
		game.messages.get(cardId)?.flags?.[game.system.id] as {
			inlineUses?: Record<string, InlineUse>;
		}
	)?.inlineUses;
	return useId ? (uses?.[useId] ?? null) : null;
}

/**
 * Clicks the free use button of the holder on the card, and the last button of each use window.
 * The use goes on the card as an Inline Use.
 */
async function useFreeLine(cardId: string, holder: string) {
	const card = await shownCard(cardId);
	const button = [
		...card.querySelectorAll<HTMLButtonElement>(
			'.nimble-card-events__line[data-event-kind="freeUse"] button.nimble-card-events__action',
		),
	].find((each) => (each.getAttribute('aria-label') ?? '').startsWith(holder));
	if (!button) throw new Error(`no free use button for ${holder} on ${cardId}`);
	await realClick(button);
	const confirmed = new WeakSet<HTMLElement>();
	const deadline = Date.now() + 20_000;
	while (!inlineUseOf(cardId, holder) && Date.now() < deadline) {
		const window = apps().find(
			(app) =>
				USE_WINDOWS.test(app.constructor.name) &&
				app.element?.isConnected &&
				!confirmed.has(app.element),
		);
		if (window) {
			confirmed.add(window.element);
			window.setPosition({ left: 760, top: 40 });
			await settle(500);
			const buttons = [...window.element.querySelectorAll<HTMLButtonElement>('.foot button')];
			await realClick(buttons.at(-1)!);
		}
		await settle(250);
	}
	await settle(1000);
	const use = inlineUseOf(cardId, holder);
	if (!use) {
		const notices = [...document.querySelectorAll('#notifications .notification')].map(
			(each) => each.textContent,
		);
		const windows = apps()
			.filter((app) => app.element?.isConnected && USE_WINDOWS.test(app.constructor.name))
			.map((app) => app.element.textContent?.replace(/\s+/g, ' ').slice(0, 400));
		throw new Error(
			`the free use of ${holder} on ${cardId} was not used: ${JSON.stringify({ line: freeUseLinesFor(cardId, holder), notices, windows })}`,
		);
	}
	return use;
}

const damageOf = (use: InlineUse) =>
	use.system.activation?.effects?.find((node) => node.type === 'damage') ?? null;

const actionsOf = (combat: Combat, actor: LiveActor) =>
	(
		combat.combatants.find((combatant) => combatant.actor?.id === actor.id)?.system as unknown as {
			actions: { base: { current: number } };
		}
	).actions.base.current;

/** Setup: a feature that casts a copy of Flame Dart (2 actions) as a reaction when an enemy misses. */
async function copyReaction() {
	const dart = (await game.packs
		.get(`${game.system.id}.nimble-spells`)!
		.getDocument(PACK_IDS.flameDart)) as Item;
	return {
		name: `${TEST_PREFIX} Copy Reaction`,
		type: 'feature',
		system: {
			rules: [
				{
					type: 'useItemFree',
					id: 'copy-reaction',
					label: 'Copy Reaction',
					uses: 'items',
					items: [{ identifier: 'flame-dart', name: dart.name, img: dart.img, uuid: dart.uuid }],
					copyIfNotOwned: true,
					triggers: ['onEnemyMiss'],
					how: 'button',
					freeOf: [],
					enemyWithin: 12,
					atEnemy: true,
					asReaction: true,
				},
			],
		},
	};
}

describe('triggers that other creatures hear (live)', () => {
	let scene: Scene;
	let combat: Combat;
	let originalSceneId: string | null = null;
	let ruleAutomation = true;
	let songweaver: LiveActor;
	let shadowmancer: LiveActor;
	let copycat: LiveActor;
	let fighterToken: TokenDocument;
	let nearGoblin: TokenDocument;
	let farGoblin: TokenDocument;
	let minionToken: TokenDocument;
	let shadowmancerToken: TokenDocument;
	let nearMissCard = '';

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		ruleAutomation = getRuleAutomationEnabled();
		await setRuleAutomationEnabled(true);
		originalSceneId = canvas.scene?.id ?? null;
		scene = await createViewedTestScene(`${TEST_PREFIX} Scene`);

		songweaver = await hero('Songweaver', 'songweaver', [
			await packItem('nimble-classes', PACK_IDS.songweaver),
			await packItem('nimble-class-features', PACK_IDS.opportunisticSnark),
			await packItem('nimble-spells', PACK_IDS.viciousMockery),
		]);
		shadowmancer = await hero('Shadowmancer', 'shadowmancer', [
			await packItem('nimble-classes', PACK_IDS.shadowmancer),
			await packItem('nimble-class-features', PACK_IDS.vengefulBlast),
			await packItem('nimble-spells', PACK_IDS.shadowBlast),
		]);
		copycat = await hero('Copycat', 'songweaver', [
			await packItem('nimble-classes', PACK_IDS.songweaver),
			await copyReaction(),
		]);
		const fighter = await hero('Fighter', '', [clubData()]);
		const goblin = await monster('Goblin', 'npc', 20);
		const skeleton = await monster('Skeleton', 'minion', 1);

		const place = (name: string, actor: LiveActor, gx: number, gy: number, side: number) =>
			placeToken(scene, {
				name: `${TEST_PREFIX} ${name}`,
				actor: actor as unknown as Actor,
				gx,
				gy,
				disposition: side,
				actorLink: actor.type === 'character',
			});
		await place('Songweaver', songweaver, 2, 2, FRIENDLY());
		shadowmancerToken = await place('Shadowmancer', shadowmancer, 2, 6, FRIENDLY());
		await place('Copycat', copycat, 1, 2, FRIENDLY());
		fighterToken = await place('Fighter', fighter, 3, 3, FRIENDLY());
		nearGoblin = await place('Near Goblin', goblin, 4, 2, HOSTILE());
		farGoblin = await place('Far Goblin', goblin, 15, 2, HOSTILE());
		minionToken = await place('Skeleton', skeleton, 4, 3, HOSTILE());
		combat = await createCombatWith([
			{ actor: songweaver as unknown as { id: string; type: string } },
			{ actor: shadowmancer as unknown as { id: string; type: string } },
			{ actor: copycat as unknown as { id: string; type: string } },
		]);
	}, LONG);

	afterAll(async () => {
		for (const app of apps()) if (USE_WINDOWS.test(app.constructor.name)) await app.close();
		await game.combats.get(combat?.id ?? '')?.delete();
		await shadowmancer?.sheet.close();
		await setRuleAutomationEnabled(ruleAutomation);
		if (originalSceneId) await game.scenes.get(originalSceneId)?.view();
		await purgeTestDocuments(TEST_PREFIX);
	}, LONG);

	describe('Opportunistic Snark', () => {
		test(
			'an enemy 2 spaces away that misses an ally gives the Songweaver a Vicious Mockery button',
			async () => {
				nearMissCard = await attack(nearGoblin, fighterToken, 1);

				expect((game.messages.get(nearMissCard)?.system as { isMiss?: boolean }).isMiss).toBe(true);
				await waitFor(
					() => freeUseLinesFor(nearMissCard, songweaver.name).length === 1,
					'the Snark line on the miss card',
				);
				const card = await shownCard(nearMissCard);
				expect(card.textContent).toContain('Vicious Mockery');
				expect(card.textContent).toContain('Reaction');
			},
			LONG,
		);

		test(
			'an enemy 13 spaces away that misses gives no button',
			async () => {
				const farMiss = await attack(farGoblin, fighterToken, 1);

				expect((game.messages.get(farMiss)?.system as { isMiss?: boolean }).isMiss).toBe(true);
				await settle(1500);
				expect(freeUseLinesFor(farMiss, songweaver.name)).toEqual([]);
			},
			LONG,
		);

		test(
			'the button casts Vicious Mockery at that enemy, as a reaction, with double damage',
			async () => {
				const actionsBefore = actionsOf(combat, songweaver);

				const cast = await useFreeLine(nearMissCard, songweaver.name);

				expect(cast.system.spellName).toBe('Vicious Mockery');
				expect(cast.system.targets).toEqual([nearGoblin.uuid]);
				expect(damageOf(cast)?.damageMultiplier).toBe(2);
				expect(actionsOf(combat, songweaver)).toBe(actionsBefore - 1);
			},
			LONG,
		);

		test(
			'a normal Vicious Mockery cast does not deal double damage',
			async () => {
				await targetToken(nearGoblin);
				const mockery = songweaver.items.getName('Vicious Mockery')!;
				const card = await mockery.activate({ fastForward: true });
				await clearTargets();

				expect(damageNodeOf(card!.id)?.damageMultiplier ?? 1).toBe(1);
			},
			LONG,
		);

		test(
			'an opportunity attack that misses gives a button too',
			async () => {
				const cardId = await attack(nearGoblin, fighterToken, 1, { opportunityAttack: true });

				expect(game.messages.get(cardId)?.flags?.[game.system.id]).toMatchObject({
					opportunityAttack: true,
				});
				await waitFor(
					() => freeUseLinesFor(cardId, songweaver.name).length === 1,
					'the Snark line on the opportunity attack card',
				);
			},
			LONG,
		);

		test(
			'the button keeps the enemy as its target while the GM views another scene',
			async () => {
				const cardId = await attack(nearGoblin, fighterToken, 1);
				await waitFor(
					() => freeUseLinesFor(cardId, songweaver.name).length === 1,
					'the Snark line',
				);
				const elsewhere = (await Scene.create({ name: `${TEST_PREFIX} Elsewhere` }))!;
				await elsewhere.view();
				await waitFor(() => canvas.scene?.id === elsewhere.id, 'the other scene');

				const cast = await useFreeLine(cardId, songweaver.name);

				expect(cast.system.targets).toEqual([nearGoblin.uuid]);
				await scene.view();
				await waitFor(() => canvas.scene?.id === scene.id, 'the test scene again');
			},
			LONG,
		);
	});

	describe('a reaction that casts a copy of a spell', () => {
		test(
			'spends 1 action, though the spell costs 2, and the hero gets no item',
			async () => {
				const cardId = await attack(nearGoblin, fighterToken, 1);
				await waitFor(
					() => freeUseLinesFor(cardId, copycat.name).length === 1,
					'the copy reaction line',
				);
				const combatant = combat.combatants.find(({ actor }) => actor?.id === copycat.id)!;
				await combatant.update({ 'system.actions.base.current': 3 } as never);
				const items = copycat.items.contents.map(({ name }) => name).sort();

				const cast = await useFreeLine(cardId, copycat.name);

				expect(cast.system.spellName).toBe('Flame Dart');
				expect(actionsOf(combat, copycat)).toBe(2);
				expect(copycat.items.contents.map(({ name }) => name).sort()).toEqual(items);
			},
			LONG,
		);
	});

	/** The fighter hits the Skeleton, and a real click on Apply Damage kills it. */
	async function killMinion(): Promise<string> {
		await (minionToken.actor as unknown as LiveActor).update({ 'system.attributes.hp.value': 1 });
		await settle(800);
		const cardId = await attack(fighterToken, minionToken, 6);
		const card = await shownCard(cardId);
		const apply = card.querySelector<HTMLButtonElement>('.nimble-button--apply-damage');
		if (!apply) throw new Error(`no Apply Damage button on ${cardId}`);
		await realClick(apply);
		await waitFor(
			() => (minionToken.actor as unknown as LiveActor).system.attributes.hp.value <= 0,
			'the minion to die',
		);
		return cardId;
	}

	describe('Vengeful Blast', () => {
		test(
			'a minion that dies gives the Shadowmancer a Shadow Blast button on the damage card',
			async () => {
				const cardId = await killMinion();

				await waitFor(
					() => freeUseLinesFor(cardId, shadowmancer.name).length === 1,
					'the Vengeful Blast line on the damage card',
				);
				expect(freeUseLinesFor(cardId, songweaver.name)).toEqual([]);

				const actionsBefore = actionsOf(combat, shadowmancer);
				const cast = await useFreeLine(cardId, shadowmancer.name);
				expect(cast.system.spellName).toBe('Shadow Blast');
				expect(actionsOf(combat, shadowmancer)).toBe(actionsBefore - 1);
			},
			LONG,
		);

		test(
			'after a Shadow Blast this turn, the next minion death still gives a button that casts',
			async () => {
				const cardId = await killMinion();
				await waitFor(
					() => freeUseLinesFor(cardId, shadowmancer.name).length === 1,
					'the second Vengeful Blast line',
				);
				const cast = await useFreeLine(cardId, shadowmancer.name);
				expect(cast.system.spellName).toBe('Shadow Blast');
			},
			LONG,
		);
	});

	describe('Shadow Blast, 1/turn', () => {
		const SLOT = 1;
		const blast = () => shadowmancer.items.getName('Shadow Blast')!;
		const messageIds = () => new Set(game.messages.contents.map(({ id }) => id));
		const castWindow = () =>
			apps().find((app) => USE_WINDOWS.test(app.constructor.name) && app.element?.isConnected);

		/** The Shadow Blast row on the Spells tab of the open sheet. */
		async function blastRow(): Promise<HTMLElement> {
			const { sheet } = shadowmancer;
			await sheet.render({ force: true });
			await waitFor(() => !!sheet.element?.querySelector('[role="tab"]'), 'the sheet tabs');
			sheet.setPosition({ left: 40, top: 40, width: 700, height: 800 });
			await settle(300);
			const spells = game.i18n.localize('NIMBLE.actorSheet.hero.tabs.spells');
			const tab = [...sheet.element.querySelectorAll<HTMLElement>('[role="tab"]')].find((each) =>
				(each.getAttribute('aria-label') || each.textContent || '').trim().startsWith(spells),
			)!;
			if (tab.getAttribute('aria-selected') !== 'true') await realClick(tab);
			const selector = `[data-row-id="${blast().id}"]`;
			await waitFor(() => !!sheet.element.querySelector(selector), 'the Shadow Blast row');
			return sheet.element.querySelector<HTMLElement>(selector)!;
		}

		const useButton = (row: HTMLElement) =>
			row.querySelector<HTMLButtonElement>('button.use, button.main')!;

		/** Presses the last button of the cast window. */
		async function confirmCast() {
			await waitFor(() => !!castWindow(), 'the cast window');
			castWindow()!.setPosition({ left: 760, top: 40 });
			await settle(500);
			const buttons = castWindow()!.element.querySelectorAll<HTMLButtonElement>('.foot button');
			await realClick([...buttons].at(-1)!);
		}

		/** Casts Shadow Blast from its row and the cast window. Gives its card. */
		async function castFromRow() {
			const before = messageIds();
			await realClick(useButton(await blastRow()));
			await confirmCast();
			const card = () => game.messages.contents.find(({ id }) => !before.has(id));
			await waitFor(() => !!card(), 'the Shadow Blast card');
			await settle(800);
			return card()!;
		}

		/** Setup: the next turn of the combat, with 3 actions for the Shadowmancer. */
		async function nextTurn() {
			await combat.nextTurn();
			const combatant = combat.combatants.find(({ actor }) => actor?.id === shadowmancer.id)!;
			await combatant.update({ 'system.actions.base.current': 3 } as never);
			await settle(500);
		}

		async function castByVengefulBlast() {
			const cardId = await killMinion();
			await waitFor(
				() => freeUseLinesFor(cardId, shadowmancer.name).length === 1,
				'the Vengeful Blast line',
			);
			return useFreeLine(cardId, shadowmancer.name);
		}

		test(
			'the first cast of a turn spends 1 action, and the card and the sheet show no pool',
			async () => {
				await nextTurn();

				const card = await castFromRow();

				expect((card.system as { spellName?: string }).spellName).toBe('Shadow Blast');
				expect(actionsOf(combat, shadowmancer)).toBe(2);
				const shown = await shownCard(card.id!);
				expect(shown.querySelector('.nimble-charge-consumption')).toBeNull();
				expect(shown.textContent).not.toMatch(/ of 1 left/);
				const row = await blastRow();
				expect(row.textContent).toContain('Used this turn');
				expect(row.textContent).not.toMatch(/1\s*\/\s*1/);
			},
			LONG,
		);

		test(
			'a second cast in the same turn is refused, with the notification, no card and no action spent',
			async () => {
				const cards = game.messages.size;
				const row = await blastRow();
				expect(useButton(row).getAttribute('aria-disabled')).toBe('true');
				await realClick(useButton(row));
				await settle(500);
				expect(castWindow()).toBeUndefined();

				// Setup: the macro that a drag of the spell to the hotbar makes.
				const macros = (
					game as unknown as {
						nimble: { macros: { createMacro(data: object, slot: number): Promise<void> } };
					}
				).nimble.macros;
				const { uuid } = blast() as unknown as { uuid: string };
				const macroIds = new Set(game.macros.map(({ id }) => id));
				const slotBefore = game.macros.get(game.user!.hotbar[SLOT] ?? '') ?? null;
				await macros.createMacro({ uuid }, SLOT);
				await shadowmancer.sheet.close();
				(shadowmancerToken.object as Token).control({ releaseOthers: true });
				await settle(500);
				try {
					await realClick(document.querySelector(`#hotbar .slot[data-slot="${SLOT}"]`)!);
					await confirmCast();

					await waitFor(
						() =>
							[...document.querySelectorAll('#notifications .notification')].some((each) =>
								each.textContent?.includes('Shadow Blast is 1/turn'),
							),
						'the notification',
					);
					await settle(800);
					expect(game.messages.size).toBe(cards);
					expect(actionsOf(combat, shadowmancer)).toBe(2);
				} finally {
					await game.user!.assignHotbarMacro(slotBefore, SLOT);
					for (const macro of game.macros.filter(({ id }) => !macroIds.has(id))) {
						await macro.delete();
					}
				}
			},
			LONG,
		);

		test(
			'Vengeful Blast casts it after the normal cast of the turn',
			async () => {
				expect((await castByVengefulBlast()).system.spellName).toBe('Shadow Blast');
			},
			LONG,
		);

		test(
			'the next turn it casts again',
			async () => {
				await nextTurn();

				await castFromRow();

				expect(actionsOf(combat, shadowmancer)).toBe(2);
			},
			LONG,
		);

		test(
			'after a cast by Vengeful Blast, the normal cast of the turn still works',
			async () => {
				await nextTurn();
				expect((await castByVengefulBlast()).system.spellName).toBe('Shadow Blast');

				const card = await castFromRow();

				expect((card.system as { spellName?: string }).spellName).toBe('Shadow Blast');
				expect(useButton(await blastRow()).getAttribute('aria-disabled')).toBe('true');
			},
			LONG,
		);

		test('20 casts outside combat all work', async () => {
			await combat.delete();
			await settle(500);

			for (let count = 1; count <= 20; count++) {
				const card = await castFromRow();
				expect((card.system as { spellName?: string }).spellName, `cast ${count}`).toBe(
					'Shadow Blast',
				);
			}
		}, 300_000);
	});
});
