/**
 * A manual Form, Beastshift and the Stormshifter features from the pack, on live Foundry V14.
 *
 * Each use, tick, End transformation, card button, Defend row, target key and token drag is real
 * pointer or key input. The API only makes the documents, sets the start values and reads results.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	createViewedTestScene,
	getAutomationToggle,
	input,
	placeableOf,
	placeToken,
	purgeTestDocuments,
	realClick,
	realDrag,
	setAutomationToggle,
	settle,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Beastshift';
const HERO_ART = 'icons/svg/cowled.svg';
const LONG = 180_000;

const PACK_IDS = {
	beastshift: 'lerWY2A6JkebdDFf',
	fearsomeBeast: 'tZkAluN0peHdleIx',
	beastOfThePack: 'bQW0Iy4BSeXNRD2x',
	beastOfNightmares: 'qFGSdrw0ZItRK00x',
	climber: '72m96ZVqFW6DeB08',
	fleetFooted: 'sBkJM9PbEaS2JDXy',
	keenSenses: '28Zm9O2n3dM7dHWU',
	phasebeast: 'gNZFAROwLFTLjmuO',
	masterOfForms: 'vx5GzoAq1L5Xl5fL',
	stormWake: 'zkVpSIg1YMBM8yWN',
	venomousGaze: 'xcmchy0Pn48UJoph',
	swiftshift: 'CM5up52Yg2TLDZKa',
	creatureOfTheFey: '7OPXz36VfeqJlc6G',
	stormborn2: '0mllwocnYaQk80P2',
	archdruid: 'TJoFoLKdKZQ5T2qb',
	windborneProtector: 'RXTu7ntZOw8otv2t',
	ragingTempest: 'Oe92DhOh8723kzob',
	masterOfStorms: 'fHm4MYPNzW9JckNz',
} as const;

const ACTOR_TRANSFORMS = [
	'Beastshift',
	'Fearsome Beast',
	'Beast of the Pack',
	'Beast of Nightmares',
] as const;
const ACTOR_TRANSFORM_IDS = [
	PACK_IDS.beastshift,
	PACK_IDS.fearsomeBeast,
	PACK_IDS.beastOfThePack,
	PACK_IDS.beastOfNightmares,
];

const AUTOMATION_KEYS = [
	'automation.applyRuleEffects',
	'automation.movementTracking',
	'automation.movementOffers',
	'automation.resourceSpending',
	'automation.resourceRecovery',
];

interface App {
	id: string;
	constructor: { name: string };
	element: HTMLElement;
	hasFrame?: boolean;
	rendered?: boolean;
	setPosition(position: object): unknown;
	render(options: object): Promise<unknown>;
	close(): Promise<unknown>;
}

interface TestEffect {
	id: string;
	name: string;
	active: boolean;
	system: { form?: { creature?: { name?: string } } | null };
	delete(): Promise<unknown>;
}

interface TestItem {
	name: string;
	img: string;
	flags: Record<string, Record<string, unknown>>;
}

interface TestActor {
	id: string;
	uuid: string;
	name: string;
	img: string;
	type: string;
	sheet: App;
	effects: Iterable<TestEffect>;
	items: { contents: TestItem[]; getName(name: string): TestItem | undefined } & Iterable<TestItem>;
	system: {
		attributes: {
			sizeCategory: string;
			hp: { value: number; max: number; temp: number };
			movement: Record<string, number>;
		};
		resources: { mana: { current: number } };
	};
	overrides: object;
	statuses: Set<string>;
	toObject(source?: boolean): Record<string, unknown>;
	update(changes: object): Promise<unknown>;
	createEmbeddedDocuments(type: 'Item' | 'ActiveEffect', data: object[]): Promise<unknown[]>;
	reset(): void;
}

interface Place {
	x: number;
	y: number;
	width: number;
	height: number;
}

type Token = TokenDocument & {
	overrides: object;
	_source: Place & { texture: { src: string }; flags: object };
};

/** What the page shows now, for the message of a failed wait. */
function pageState() {
	const windows = apps()
		.filter((app) => app.element?.isConnected && app.hasFrame)
		.map(
			(app) =>
				`${app.constructor.name} [${[...app.element.querySelectorAll('button')]
					.map((button) => clean(button.textContent ?? '') || button.getAttribute('aria-label'))
					.filter(Boolean)
					.slice(0, 12)
					.join(' | ')}]`,
		);
	const notices = [...document.querySelectorAll('#notifications .notification')].map((each) =>
		clean(each.textContent ?? ''),
	);
	const cards = game.messages.contents
		.slice(-3)
		.map((message) => `${message.type}: ${clean(message.flavor ?? '').slice(0, 60)}`);
	const targets = [...(game.user?.targets ?? [])].map((token) => token.name);
	const hover = canvas.tokens?.hover?.name ?? null;
	return JSON.stringify({ windows, notices, cards, targets, hover });
}

/** waitFor, with what the page shows in the message when it fails. */
async function waitUntil(
	predicate: () => boolean,
	label: string,
	options: { timeout?: number; interval?: number } = {},
) {
	try {
		await waitFor(predicate, label, options);
	} catch (error) {
		throw new Error(`${(error as Error).message}; page: ${pageState()}`);
	}
}

const apps = () => [...foundry.applications.instances.values()] as unknown as App[];
const appNamed = (name: string) =>
	apps().filter((app) => app.constructor.name === name && app.element?.isConnected);
const actorOf = (token: TokenDocument) => token.actor as unknown as TestActor;
const actorTransformOf = (actor: TestActor) =>
	[...actor.effects].find(({ system }) => system.form) ?? null;
const actorTransformName = (actor: TestActor) => actorTransformOf(actor)?.name ?? null;
const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

async function packSources(ids: readonly string[]) {
	const pack = game.packs.get(`${game.system.id}.nimble-class-features`)!;
	const sources: Record<string, unknown>[] = [];
	for (const id of ids) {
		const document = await pack.getDocument(id);
		if (!document) throw new Error(`no pack item ${id}`);
		const source = (document as Item).toObject() as Record<string, unknown>;
		delete source._id;
		sources.push(source);
	}
	return sources;
}

/** A level 6 hero (DEX 3, WIL 3, 30 HP, 12 mana) with these pack items. */
async function makeHero(name: string, ids: readonly string[], items: object[] = []) {
	const hero = (await Actor.create({
		name: `${TEST_PREFIX} ${name}`,
		type: 'character',
		img: HERO_ART,
		ownership: { default: 3 },
		prototypeToken: { texture: { src: HERO_ART }, actorLink: true },
		system: {
			abilities: { dexterity: { baseValue: 3 }, will: { baseValue: 3 } },
			attributes: { hp: { value: 30, max: 30, temp: 0 } },
			resources: { mana: { baseMax: 12, current: 12 }, highestUnlockedSpellTier: 6 },
			classData: { levels: Array.from({ length: 6 }, () => 'stormshifter') },
		},
	} as never)) as unknown as TestActor;
	await hero.createEmbeddedDocuments('Item', [...(await packSources(ids)), ...items]);
	return hero;
}

async function makeMonster(name: string, data: object = {}) {
	return (await Actor.create({
		name: `${TEST_PREFIX} ${name}`,
		type: 'npc',
		img: 'icons/svg/mystery-man.svg',
		system: { attributes: { hp: { value: 40, max: 40, temp: 0 } } },
		...data,
	} as never)) as unknown as TestActor;
}

async function placeHero(scene: Scene, hero: TestActor, gx: number, gy: number) {
	const token = (await placeToken(scene, {
		name: hero.name,
		actor: hero as never,
		gx,
		gy,
		disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		actorLink: true,
	})) as Token;
	await token.update({ texture: { src: HERO_ART } } as never);
	return token;
}

/** The charges left in a pool of an item, as the item stores them. */
function poolOf(actor: TestActor, itemName: string, pool: string): number | null {
	const pools = actor.items.getName(itemName)?.flags?.[game.system.id]?.chargePools as
		| Record<string, { current: number }>
		| undefined;
	return pools?.[pool]?.current ?? null;
}

/** Setup: the charges left in a pool of an item. */
async function setPool(actor: TestActor, itemName: string, pool: string, current: number) {
	if (poolOf(actor, itemName, pool) === current) return;
	await (actor.items.getName(itemName) as unknown as Item).update({
		[`flags.${game.system.id}.chargePools.${pool}.current`]: current,
	} as never);
	await waitUntil(() => poolOf(actor, itemName, pool) === current, `${current} in ${pool}`);
}

const stillTokens = () =>
	waitUntil(
		() =>
			canvas.tokens!.placeables.every(
				(token) =>
					!(token as unknown as { animationContexts: Map<string, unknown> }).animationContexts.size,
			),
		'the animations of the tokens',
	);

/** Leaves out the parts that change with every write: `_stats` and the adjacency cache. */
function withoutNoise(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(withoutNoise);
	if (!value || typeof value !== 'object') return value;
	const copy: Record<string, unknown> = {};
	for (const [key, each] of Object.entries(value)) {
		if (key === '_stats') continue;
		copy[key] = withoutNoise(each);
	}
	const flags = copy.flags as Record<string, Record<string, unknown>> | undefined;
	if (flags?.[game.system.id]) {
		const { adjacency: _adjacency, ...rest } = flags[game.system.id]!;
		flags[game.system.id] = rest;
		if (!Object.keys(rest).length) delete flags[game.system.id];
	}
	return copy;
}

/** The stored and the prepared data of an actor and its token. */
function dataOf(token: Token) {
	const actor = actorOf(token);
	return JSON.parse(
		JSON.stringify(
			withoutNoise({
				actor: actor.toObject(),
				shown: [actor.name, actor.img, actor.toObject(false).system, actor.overrides],
				token: token.toObject(),
				shownToken: [token.toObject(false), token.overrides],
			}),
		),
	) as {
		actor: { items: { name: string; flags: Record<string, any> }[]; system: any };
		shown: [string, string, any, object];
		token: Record<string, unknown>;
		shownToken: [Record<string, unknown>, object];
	};
}

/** The data of `before` with this many charges of this item's pool spent. */
function spent(before: ReturnType<typeof dataOf>, itemName: string, pool: string, charges = 1) {
	const expected = structuredClone(before);
	const item = expected.actor.items.find(({ name }) => name === itemName)!;
	item.flags[game.system.id].chargePools[pool].current -= charges;
	return expected;
}

/** The element is on top at its centre, so a real click lands on it. */
async function press(element: Element | null | undefined, what: string) {
	if (!element) throw new Error(`no ${what}`);
	element.scrollIntoView({ block: 'center' });
	await settle(150);
	const { x, y, width, height } = element.getBoundingClientRect();
	const top = document.elementFromPoint(x + width / 2, y + height / 2);
	if (!top || !(element === top || element.contains(top) || top.contains(element))) {
		const cover = top ? `${top.tagName}.${[...top.classList].join('.')}` : 'nothing';
		throw new Error(
			`${what} is covered by ${cover} at ${Math.round(x)},${Math.round(y)} (${Math.round(width)}x${Math.round(height)}); page: ${pageState()}`,
		);
	}
	await realClick(element);
}

function buttonIn(root: ParentNode | null | undefined, label: string | RegExp) {
	return (
		[...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((button) => {
			const texts = [clean(button.textContent ?? ''), button.getAttribute('aria-label') ?? ''];
			return texts.some((text) => (typeof label === 'string' ? text === label : label.test(text)));
		}) ?? null
	);
}

async function closeWindows() {
	for (const app of apps()) if (app.hasFrame && app.rendered !== false) await app.close();
	await waitUntil(
		() => !apps().some((app) => app.hasFrame && app.element?.isConnected),
		'no windows',
	);
}

/** Hides the Combat System panel, which covers the canvas and the windows. */
async function closeCombatPanel() {
	for (const app of apps()) {
		if (/Combat System/.test((app as unknown as { title?: string }).title ?? '')) await app.close();
	}
	const style = document.getElementById('beastshift-test-style') ?? document.createElement('style');
	style.id = 'beastshift-test-style';
	style.textContent = '#nimble-minion-group-attack-panel { display: none !important; }';
	document.head.append(style);
}

/** Opens the hero sheet at the left of the page (setup) and clicks its tab. */
async function openSheet(actor: TestActor, tab: string) {
	await actor.sheet.render({ force: true });
	await waitUntil(
		() => !!actor.sheet.element?.querySelector('[role=tab]'),
		`the sheet of ${actor.name}`,
	);
	actor.sheet.setPosition({ left: 20, top: 20, width: 720, height: 860 });
	await settle(400);
	const root = actor.sheet.element;
	const tabButton = [...root.querySelectorAll('[role=tab]')].find((each) =>
		clean(each.textContent ?? '').startsWith(tab),
	);
	if (tabButton && tabButton.getAttribute('aria-selected') !== 'true') {
		await press(tabButton, `the ${tab} tab`);
		await settle(400);
	}
	return root;
}

/** The newest window of this class, moved next to the sheet (setup). */
async function nextWindow(name: string, after: Set<HTMLElement> = new Set()) {
	let found: App | undefined;
	await waitUntil(() => {
		found = appNamed(name)
			.filter((app) => !after.has(app.element))
			.at(-1);
		return !!found?.element?.querySelector('button');
	}, `the ${name} window`);
	found!.setPosition({ left: 760, top: 40 });
	await settle(500);
	return found!;
}

/** The open windows of a class, as their elements: an opened again window keeps its id. */
const openWindows = (name: string) => new Set(appNamed(name).map((app) => app.element));

const footButtons = (app: App) => [
	...app.element.querySelectorAll<HTMLButtonElement>('.foot button'),
];

/** Clicks the label of a tick box in a window. */
async function tick(root: HTMLElement, text: string | RegExp, selector = 'label') {
	const label = [...root.querySelectorAll<HTMLElement>(selector)].find((each) =>
		typeof text === 'string'
			? clean(each.textContent ?? '').includes(text)
			: text.test(each.textContent ?? ''),
	);
	await press(label?.querySelector('input') ?? label, `the tick "${text}"`);
}

const newMessageIds = (before: Set<string>) =>
	game.messages.contents
		.filter((message) => !before.has(message.id!))
		.map((message) => message.id!);
const messageIds = () => new Set(game.messages.contents.map((message) => message.id!));

/** Shows the chat log (setup) and gives the visible card of a message. */
async function cardOf(id: string) {
	const sidebar = ui.sidebar as unknown as {
		expand(): void;
		changeTab(tab: string, group: string): void;
	};
	sidebar.expand();
	sidebar.changeTab('chat', 'primary');
	let card: HTMLElement | null = null;
	await waitUntil(() => {
		card =
			[...document.querySelectorAll<HTMLElement>(`#sidebar [data-message-id="${id}"]`)].find(
				(each) => each.getBoundingClientRect().width > 100,
			) ?? null;
		return !!card && card.getBoundingClientRect().right <= window.innerWidth;
	}, `the card ${id} in the chat log`);
	await settle(300);
	return card!;
}

/** Clicks Use on the sheet. Gives nothing; the windows that follow are the caller's. */
async function clickUse(actor: TestActor, item: string, tab = 'Features') {
	const sheet = await openSheet(actor, tab);
	await press(sheet.querySelector(`button[aria-label="Use ${item}"]`), `Use ${item}`);
}

/**
 * Uses a Form item with real clicks: Use on the sheet, the boon ticks, then the last button of
 * the use window. Waits for the Form.
 */
async function useActorTransform(actor: TestActor, item: string, { boons = [] as string[] } = {}) {
	const before = messageIds();
	const windows = openWindows('ItemActivationConfigDialog');
	await clickUse(actor, item);
	const window = await nextWindow('ItemActivationConfigDialog', windows);
	for (const boon of boons) await tick(window.element, boon, 'label.feature');
	await press(footButtons(window).at(-1), `the last button of the ${item} window`);
	await waitUntil(() => actorTransformName(actor) === item, `the Form ${item}`, {
		timeout: 20_000,
	});
	await stillTokens();
	await settle(800);
	return newMessageIds(before);
}

/** Clicks End transformation on the sheet and waits until the values from before the Form are back. */
async function endActorTransform(actor: TestActor) {
	const before = messageIds();
	const form = actorTransformOf(actor)!.id;
	const sheet = await openSheet(actor, 'Features');
	await waitUntil(() => !!buttonIn(sheet, 'End transformation'), 'End transformation');
	await press(buttonIn(sheet, 'End transformation'), 'End transformation');
	await waitUntil(() => ![...actor.effects].some(({ id }) => id === form), 'the end of the Form');
	await waitUntil(
		() =>
			!(actor.toObject().flags as Record<string, Record<string, unknown>>)?.[game.system.id]
				?.beforeForm,
		'the values from before the Form',
	);
	await stillTokens();
	await settle(800);
	await closeWindows();
	return newMessageIds(before);
}

const USE_WINDOWS = /^(ItemActivationConfigDialog|SpellUpcastDialog)$/;

/** The use and cast windows that a click of this file already confirmed. */
const confirmed = new WeakSet<HTMLElement>();

/**
 * Clicks the last button of each use or cast window until `done` is true. A use can open one
 * window, two (a Form step and then its own) or none.
 */
async function confirmUntil(done: () => boolean, label: string, timeout = 20_000) {
	const deadline = Date.now() + timeout;
	while (Date.now() < deadline) {
		if (done()) return;
		const app = apps().find(
			(each) =>
				USE_WINDOWS.test(each.constructor.name) &&
				!!each.element?.isConnected &&
				!confirmed.has(each.element) &&
				!!each.element.querySelector('.foot button'),
		);
		if (app) {
			confirmed.add(app.element);
			app.setPosition({ left: 760, top: 40 });
			await settle(600);
			await press(footButtons(app).at(-1), `the last button of ${app.constructor.name}`);
		}
		await settle(250);
	}
	if (!done()) throw new Error(`Timed out waiting for ${label}; page: ${pageState()}`);
}

/** The new chat card of a cast of this spell. */
const spellCard = (before: Set<string>, spell: string) =>
	game.messages.contents.find(
		(message) =>
			!before.has(message.id!) &&
			message.type === 'spell' &&
			(message.system as { spellName?: string }).spellName === spell,
	) ?? null;

/** Clicks Cast on the Spells tab and the last button of its window. Gives the spell card. */
async function cast(actor: TestActor, spell: string) {
	const before = messageIds();
	const sheet = await openSheet(actor, 'Spells');
	await press(sheet.querySelector(`button[aria-label="Cast ${spell}"]`), `Cast ${spell}`);
	await confirmUntil(() => !!spellCard(before, spell), `the card of ${spell}`);
	await settle(1500);
	await closeWindows();
	return spellCard(before, spell)!;
}

/** Picks a row of a ChoiceDialog, if one opens, and confirms it. Gives the rows. */
async function choose(option: string, opened: Set<HTMLElement>) {
	let window: App | undefined;
	try {
		window = await nextWindow('ChoiceDialog', opened);
	} catch {
		return null;
	}
	const radios = [...window.element.querySelectorAll<HTMLElement>('[role=radio]')];
	const options = radios.map((radio) => clean(radio.textContent ?? ''));
	await press(
		radios.find((radio) => clean(radio.textContent ?? '').includes(option)),
		`the choice ${option}`,
	);
	await press(footButtons(window).at(-1), 'the last button of the choice');
	return options;
}

/** The free use buttons on a card. */
async function freeUseButtons(cardId: string) {
	const card = await cardOf(cardId);
	return [
		...card.querySelectorAll<HTMLButtonElement>(
			'.nimble-card-events__line[data-event-kind="freeUse"] button.nimble-card-events__action',
		),
	];
}

/** The state of the first free use line of a card: waiting, using or used. */
function freeUseState(cardId: string) {
	const events = (
		game.messages.get(cardId)?.flags?.[game.system.id] as {
			events?: { action?: { kind?: string; state?: string } }[];
		}
	)?.events;
	return events?.find(({ action }) => action?.kind === 'freeUse')?.action?.state ?? null;
}

/** Clicks the free use button of a card, picks the spell and casts it. The line's card hosts the use. */
async function castForFree(cardId: string, spell: string) {
	const opened = openWindows('ChoiceDialog');
	const [button] = await freeUseButtons(cardId);
	await press(button, `the free use button on ${cardId}`);
	const newChoice = () => appNamed('ChoiceDialog').some(({ element }) => !opened.has(element));
	const useWindow = () =>
		apps().some(
			(app) =>
				USE_WINDOWS.test(app.constructor.name) &&
				!!app.element?.isConnected &&
				!confirmed.has(app.element),
		);
	await waitUntil(() => newChoice() || useWindow(), 'a choice or a cast window');
	const options = newChoice() ? await choose(spell, opened) : null;
	await confirmUntil(() => freeUseState(cardId) === 'used', `the free ${spell}`);
	await settle(1500);
	await closeWindows();
	return { options, state: freeUseState(cardId) };
}

/** The Movement Offers on the cards. */
const movementOffers = () =>
	game.messages.contents.flatMap((message) =>
		((message.system as { movementOffers?: Record<string, unknown>[] }).movementOffers ?? []).map(
			(offer) => ({ card: message.id, ...offer }),
		),
	) as { card: string; kind: string; spaces: number; state: string; movedSpaces: number | null }[];

/** Pans the canvas so this canvas point is at this place of the screen (setup). */
async function showOnScreen(point: { x: number; y: number }, screen = { x: 950, y: 450 }) {
	const middle = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
	await canvas.animatePan({
		x: point.x + (middle.x - screen.x),
		y: point.y + (middle.y - screen.y),
		scale: 1,
		duration: 0,
	});
	await settle(400);
}

/** Targets a token with the T key, with the pointer over it. */
async function targetByKey(tokenDocument: TokenDocument) {
	await closeWindows();
	const token = placeableOf(tokenDocument);
	await showOnScreen(token.center);
	const { x, y } = canvas.clientCoordinatesFromCanvas(token.center);
	await input([
		{ move: [x + 30, y + 30] },
		{ move: [x, y], steps: 4 },
		{ wait: 300 },
		{ press: 't' },
	]);
	await waitUntil(() => game.user!.targets.has(token as never), `the target ${tokenDocument.name}`);
}

async function clearTargets() {
	for (const token of [...game.user!.targets]) token.setTarget(false, { releaseOthers: false });
	await settle(200);
}

let automation: Record<string, boolean> = {};

async function automationOn() {
	automation = Object.fromEntries(AUTOMATION_KEYS.map((key) => [key, getAutomationToggle(key)]));
	for (const key of AUTOMATION_KEYS) if (!automation[key]) await setAutomationToggle(key, true);
	if (game.paused) game.togglePause(false, { broadcast: true } as never);
}

async function automationBack() {
	for (const [key, value] of Object.entries(automation)) {
		if (getAutomationToggle(key) !== value) await setAutomationToggle(key, value);
	}
}

async function cleanUp() {
	await closeWindows().catch(() => {});
	document.getElementById('beastshift-test-style')?.remove();
	for (const combat of [...game.combats]) {
		if (combat.scene?.name?.startsWith(TEST_PREFIX)) await combat.delete();
	}
	await purgeTestDocuments(TEST_PREFIX);
}

describe('each Beastshift form from the pack', () => {
	let hero: TestActor;
	let token: Token;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Forms`);
		hero = await makeHero('Tessa', ACTOR_TRANSFORM_IDS);
		token = await placeHero(scene, hero, 8, 6);
		await setPool(hero, 'Beastshift', 'beastshift', 2);
		await hero.update({
			'system.attributes.hp.value': 22,
			'system.attributes.hp.temp': 4,
		});
		await hero.createEmbeddedDocuments('ActiveEffect', [
			{
				name: `${TEST_PREFIX} Blessing`,
				type: 'nimble',
				img: 'icons/svg/aura.svg',
				changes: [{ key: 'system.attributes.movement.walk', type: 'add', value: '1' }],
			},
		]);
		hero.reset();
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		await cleanUp();
		await automationBack();
	});

	/** Setup: no Form, 22 of 30 HP, 4 temp HP, and a used Beastshift pool. */
	async function fresh(charges = 2) {
		await closeWindows();
		const form = actorTransformOf(hero);
		if (form) {
			await form.delete();
			await waitUntil(() => !actorTransformOf(hero), 'no Form');
		}
		await waitUntil(
			() =>
				!(hero.toObject().flags as Record<string, Record<string, unknown>>)?.[game.system.id]
					?.beforeForm,
			'the values from before the Form',
		);
		await stillTokens();
		await hero.update({ 'system.attributes.hp.value': 22, 'system.attributes.hp.temp': 4 });
		await setPool(hero, 'Beastshift', 'beastshift', charges);
		await settle(300);
	}

	const looks = {
		Beastshift: { size: 'tiny', width: 0.5, temp: 4 },
		'Fearsome Beast': { size: 'large', width: 2, temp: 9 },
		'Beast of the Pack': { size: 'medium', width: 1, temp: 4 },
		'Beast of Nightmares': { size: 'tiny', width: 0.5, temp: 4 },
	} as const;

	test.each(ACTOR_TRANSFORMS)(
		'%s starts its Form from the Use button, and End transformation gives all data back',
		async (form) => {
			await fresh();
			const before = dataOf(token);
			const charges = poolOf(hero, 'Beastshift', 'beastshift')!;
			const art = hero.items.getName(form)!.img;
			const look = looks[form];

			await useActorTransform(hero, form);

			expect({
				form: actorTransformName(hero),
				size: hero.system.attributes.sizeCategory,
				width: token._source.width,
				art: [hero.img, token.texture.src],
				storedArt: [hero.toObject().img, token._source.texture.src],
				temp: hero.system.attributes.hp.temp,
				hp: hero.system.attributes.hp.value,
				charges: poolOf(hero, 'Beastshift', 'beastshift'),
			}).toEqual({
				form,
				size: look.size,
				width: look.width,
				art: [art, art],
				storedArt: [HERO_ART, HERO_ART],
				temp: look.temp,
				hp: 22,
				charges: charges - 1,
			});

			await endActorTransform(hero);

			const expected = spent(before, 'Beastshift', 'beastshift');
			if (form === 'Fearsome Beast') {
				// Temp HP do not stack: the Form's 9 took the place of the 4, and they end with it.
				expected.actor.system.attributes.hp.temp = 0;
				expected.shown[2].attributes.hp.temp = 0;
			}
			expect(dataOf(token)).toEqual(expected);
		},
		LONG,
	);

	test(
		'a use of Beast of Nightmares in Beast of the Pack ends the first Form, starts the second, and the end gives the own data back',
		async () => {
			await fresh(3);
			const before = dataOf(token);
			await useActorTransform(hero, 'Beast of the Pack');
			const first = actorTransformOf(hero)!.id;

			await useActorTransform(hero, 'Beast of Nightmares');

			expect({
				forms: [...hero.effects].filter(({ system }) => system.form).map(({ name }) => name),
				firstGone: ![...hero.effects].some(({ id }) => id === first),
				size: hero.system.attributes.sizeCategory,
				width: token._source.width,
				charges: poolOf(hero, 'Beastshift', 'beastshift'),
			}).toEqual({
				forms: ['Beast of Nightmares'],
				firstGone: true,
				size: 'tiny',
				width: 0.5,
				charges: 1,
			});

			await endActorTransform(hero);

			expect(dataOf(token)).toEqual(spent(before, 'Beastshift', 'beastshift', 2));
		},
		LONG,
	);
});

describe('the Chimeric Boon choice of a Direbeast', () => {
	let hero: TestActor;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Boons`);
		hero = await makeHero('Tessa', [
			...ACTOR_TRANSFORM_IDS,
			PACK_IDS.climber,
			PACK_IDS.fleetFooted,
			PACK_IDS.keenSenses,
			PACK_IDS.masterOfForms,
		]);
		await placeHero(scene, hero, 8, 6);
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		await cleanUp();
		await automationBack();
	});

	test(
		"lists the hero's boons up to the limit of Master of Forms, and a ticked boon is on only during the Form",
		async () => {
			const walk = hero.system.attributes.movement.walk;
			const windows = openWindows('ItemActivationConfigDialog');
			await clickUse(hero, 'Fearsome Beast');
			const window = await nextWindow('ItemActivationConfigDialog', windows);
			const rows = [...window.element.querySelectorAll('label.feature')].map((row) =>
				clean(row.textContent ?? ''),
			);

			expect(clean(window.element.textContent ?? '')).toContain('Choose up to 2');
			expect(rows).toHaveLength(3);
			for (const boon of ['Climber', 'Fleet Footed', 'Keen Senses']) {
				expect(rows.some((row) => row.startsWith(boon))).toBe(true);
			}

			await tick(window.element, 'Climber', 'label.feature');
			await press(footButtons(window).at(-1), 'the last button of the Fearsome Beast window');
			await waitUntil(() => actorTransformName(hero) === 'Fearsome Beast', 'the Form');
			await settle(1000);

			const climber = () => [...hero.effects].find(({ name }) => name === 'Climber');
			expect(climber()?.active).toBe(true);
			expect([hero.system.attributes.movement.walk, hero.system.attributes.movement.climb]).toEqual(
				[walk, walk],
			);
			expect([...hero.effects].map(({ name }) => name)).not.toContain('Fleet Footed');

			await endActorTransform(hero);

			expect(climber()).toBeUndefined();
			expect(hero.system.attributes.movement.climb).toBe(0);
		},
		LONG,
	);
});

/** Opens the Token HUD with a real right click on the token. */
async function openHud(tokenDocument: TokenDocument) {
	await closeWindows();
	const token = placeableOf(tokenDocument);
	await showOnScreen(token.center);
	const { x, y } = canvas.clientCoordinatesFromCanvas(token.center);
	await input([
		{ move: [x + 40, y + 40] },
		{ move: [x, y], steps: 4 },
		{ wait: 300 },
		{ down: true, button: 'right' },
		{ up: true, button: 'right' },
	]);
	await waitUntil(
		() =>
			!!document.querySelector('#token-hud.active, #token-hud[open]') ||
			!!hudButton('Transform') ||
			!!hudButton('End transformation'),
		'the Token HUD',
	);
}

const hudButton = (label: string) =>
	document.querySelector<HTMLButtonElement>(`#token-hud button[aria-label="${label}"]`);

/** Drags an actor from the Actors sidebar onto an element, with real pointer input. */
async function dragActor(name: string, onto: Element) {
	ui.sidebar.expand();
	ui.sidebar.changeTab('actors', 'primary');
	await settle(500);
	const row = [...document.querySelectorAll('#actors li.directory-item, #actors li.entry')].find(
		(each) => clean(each.textContent ?? '') === name,
	);
	if (!row) throw new Error(`no sidebar row for ${name}`);
	row.scrollIntoView({ block: 'center' });
	await settle(200);
	const centre = (element: Element): [number, number] => {
		const { x, y, width, height } = element.getBoundingClientRect();
		return [x + width / 2, y + height / 2];
	};
	const [fromX, fromY] = centre(row);
	const top = document.elementFromPoint(fromX, fromY);
	if (!top || !(row === top || row.contains(top))) {
		throw new Error(`the sidebar row of ${name} is covered by ${top?.className ?? 'nothing'}`);
	}
	await input([
		{ move: [fromX, fromY] },
		{ down: true },
		{ move: [fromX - 12, fromY + 4], steps: 3 },
		{ move: centre(onto), steps: 12 },
		{ wait: 200 },
		{ up: true },
	]);
	await settle(700);
}

describe('a manual Form from the Token HUD', () => {
	const OWL_ART = 'icons/svg/wing.svg';
	let hero: TestActor;
	let token: Token;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Manual Form`);
		await makeMonster('Owl', {
			img: OWL_ART,
			system: { attributes: { sizeCategory: 'tiny', hp: { value: 4, max: 4, temp: 0 } } },
			prototypeToken: { texture: { src: OWL_ART }, width: 0.5, height: 0.5, depth: 0.5 },
		});
		hero = await makeHero('Mira', []);
		token = await placeHero(scene, hero, 8, 6);
		await hero.update({
			'system.attributes.hp.value': 22,
			'system.attributes.hp.temp': 3,
			'system.attributes.wounds.value': 1,
			'system.resources.mana.current': 7,
		});
		await hero.createEmbeddedDocuments('ActiveEffect', [
			{
				name: `${TEST_PREFIX} Mark`,
				type: 'nimble',
				img: 'icons/svg/target.svg',
				changes: [{ key: 'system.attributes.armor.bonus', mode: 2, value: '1' }],
			},
		] as never);
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		await cleanUp();
		await automationBack();
	});

	test(
		'starts on the Token HUD with a dragged creature, ends on the Token HUD, and gives all data back',
		async () => {
			const before = dataOf(token);
			const windows = openWindows('ChoiceDialog');

			await openHud(token);
			await press(hudButton('Transform'), 'Transform on the Token HUD');
			const dialog = await nextWindow('ChoiceDialog', windows);
			// The window is wide: keep it clear of the actors sidebar, where the drag starts.
			dialog.setPosition({ left: 20, top: 40 });
			await settle(400);
			await dragActor(`${TEST_PREFIX} Owl`, dialog.element.querySelector('.rail')!);
			await waitUntil(
				() => clean(dialog.element.textContent ?? '').includes(`${TEST_PREFIX} Owl`),
				'the Owl in the window',
			);
			await press(buttonIn(dialog.element, 'Transform'), 'Transform in the window');
			await waitUntil(() => !!actorTransformOf(hero), 'the Form', { timeout: 20_000 });
			await stillTokens();

			expect({
				img: hero.img,
				size: hero.system.attributes.sizeCategory,
				width: token._source.width,
			}).toEqual({
				img: OWL_ART,
				size: 'tiny',
				width: 0.5,
			});

			const form = actorTransformOf(hero)!.id;
			await openHud(token);
			await press(hudButton('End transformation'), 'End transformation on the Token HUD');
			await waitUntil(
				() => ![...hero.effects].some(({ id }) => id === form),
				'the end of the Form',
			);
			await stillTokens();
			await settle(800);

			expect(dataOf(token)).toEqual(before);
		},
		LONG,
	);
});

describe('an item Form on another creature', () => {
	const OWL_ART = 'icons/svg/wing.svg';
	const WORG_ART = 'icons/svg/pawprint.svg';
	let hero: TestActor;
	let worgToken: Token;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Item Form`);
		const owl = await makeMonster('Owl', {
			img: OWL_ART,
			system: { attributes: { sizeCategory: 'tiny', hp: { value: 4, max: 4, temp: 0 } } },
			prototypeToken: { texture: { src: OWL_ART }, width: 0.5, height: 0.5, depth: 0.5 },
		});
		const worg = await makeMonster('Worg', {
			img: WORG_ART,
			prototypeToken: { texture: { src: WORG_ART } },
		});
		hero = await makeHero('Kira', []);
		await placeHero(scene, hero, 8, 6);
		worgToken = (await placeToken(scene, {
			name: `${TEST_PREFIX} Worg`,
			actor: worg as never,
			gx: 12,
			gy: 6,
			disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
		})) as Token;
		await worgToken.update({ texture: { src: WORG_ART } } as never);
		await actorOf(worgToken).update({ 'system.attributes.hp.value': 31 });

		const effectId = foundry.utils.randomID();
		const [item] = (await hero.createEmbeddedDocuments('Item', [
			{
				name: `${TEST_PREFIX} Owl Curse`,
				type: 'feature',
				img: 'icons/svg/wing.svg',
				system: {
					activation: {
						cost: { type: 'action', quantity: 1, details: '', isReaction: false },
						targets: { count: 1 },
						effects: [
							{
								id: foundry.utils.randomID(),
								type: 'applyEffect',
								effectId,
								recipient: 'targets',
								parentNode: null,
								parentContext: null,
							},
						],
					},
				},
			},
		])) as unknown as Item[];
		await item!.createEmbeddedDocuments(
			'ActiveEffect',
			[
				{
					_id: effectId,
					name: `${TEST_PREFIX} Owl Shape`,
					img: OWL_ART,
					type: 'nimble',
					transfer: false,
					system: {
						transformation: {
							creature: { uuid: owl.uuid, name: owl.name, img: null },
							look: { name: 'own', art: 'form', vision: 'own', light: 'own' },
							numbers: {
								hp: 'keep',
								armor: 'keep',
								saves: 'higher',
								speeds: 'higher',
								size: 'form',
								defenses: 'keep',
							},
							hp: { max: 'creature', formula: '', endAtZero: false, extraDamage: false },
							keepAtEnd: { hp: true, tempHp: true, wounds: true, pools: true },
							keep: {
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
							abilities: {
								features: true,
								actions: true,
								bloodied: false,
								lastStand: false,
								actionCost: 1,
							},
							always: [],
							never: [],
							moreAbilities: [],
							endable: true,
						},
					},
				},
			] as never,
			{ keepId: true } as never,
		);
		actorOf(worgToken).reset();
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		await clearTargets();
		await cleanUp();
		await automationBack();
	});

	test(
		'transforms the target from the Use button and Apply to Targets, and End transformation gives its data back',
		async () => {
			const worg = actorOf(worgToken);
			const before = dataOf(worgToken);
			await targetByKey(worgToken);
			const messages = messageIds();

			await clickUse(hero, `${TEST_PREFIX} Owl Curse`);
			await confirmUntil(() => newMessageIds(messages).length > 0, 'the card of the Owl Curse');
			await clearTargets();
			await closeWindows();
			const [cardId] = newMessageIds(messages);
			const card = await cardOf(cardId!);
			await waitUntil(() => !!buttonIn(card, 'Apply to Targets'), 'Apply to Targets');
			await press(buttonIn(card, 'Apply to Targets'), 'Apply to Targets');
			await waitUntil(() => !!actorTransformOf(worg), 'the Form on the Worg', { timeout: 20_000 });
			await stillTokens();

			expect({
				form: actorTransformOf(worg)?.system.form?.creature?.name,
				size: worg.system.attributes.sizeCategory,
				width: worgToken._source.width,
				art: worgToken.texture.src,
				hp: worg.system.attributes.hp.value,
				hero: actorTransformOf(hero),
			}).toEqual({
				form: `${TEST_PREFIX} Owl`,
				size: 'tiny',
				width: 0.5,
				art: OWL_ART,
				hp: 31,
				hero: null,
			});

			await endActorTransform(worg);

			expect(dataOf(worgToken)).toEqual(before);
		},
		LONG,
	);
});

describe('a teleport from Phasebeast', () => {
	let hero: TestActor;
	let token: Token;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Teleport`);
		hero = await makeHero('Tessa', [...ACTOR_TRANSFORM_IDS, PACK_IDS.phasebeast]);
		token = await placeHero(scene, hero, 10, 10);
		await scene.createEmbeddedDocuments('Wall', [{ c: [1150, 700, 1150, 1400] }] as never);
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		await cleanUp();
		await automationBack();
	});

	test(
		'arms the token when the Form starts, and a drag through a wall lands as a teleport',
		async () => {
			const cards = await useActorTransform(hero, 'Beast of the Pack', { boons: ['Phasebeast'] });
			const offer = () =>
				movementOffers().find(({ card, kind }) => cards.includes(card) && kind === 'teleport');
			await waitUntil(() => !!offer(), 'the teleport offer');
			expect(offer()).toMatchObject({ kind: 'teleport', spaces: 6 });
			await closeWindows();
			await (ui.sidebar as unknown as { collapse(): void }).collapse();
			const start = { x: token._source.x, y: token._source.y };
			await showOnScreen(placeableOf(token).center, { x: 600, y: 450 });
			const records: { kind: string; spaces: number; teleportSpaces: number; action: string }[] =
				[];
			const hook = Hooks.on(
				`${game.system.id}.movementFinished` as never,
				((record: never) => records.push(record)) as never,
			);

			try {
				const center = placeableOf(token).center;
				await realDrag(token, { x: center.x + 300, y: center.y });
				await waitFor(() => records.length > 0, 'the record of the move').catch(() => {});
			} finally {
				Hooks.off(`${game.system.id}.movementFinished` as never, hook);
			}

			expect({ x: token._source.x, y: token._source.y }).toEqual({ x: start.x + 300, y: start.y });
			expect(records).toHaveLength(1);
			expect(records[0]).toMatchObject({ kind: 'teleport', teleportSpaces: 3, spaces: 0 });
			await waitUntil(() => offer()?.state !== 'open', 'the offer to be used');
			expect(offer()).toMatchObject({ movedSpaces: 3 });
		},
		LONG,
	);
});

const MEND = `${TEST_PREFIX} Mend`;
const BOLT = `${TEST_PREFIX} Bolt`;

/** A cantrip that is not an attack, and a tier 1 attack spell that can crit. */
const SPELLS = [
	{
		name: MEND,
		type: 'spell',
		img: 'icons/svg/heal.svg',
		system: {
			tier: 0,
			school: 'radiant',
			activation: { cost: { type: 'action', quantity: 1 }, targets: { count: 1 }, effects: [] },
		},
	},
	{
		name: BOLT,
		type: 'spell',
		img: 'icons/svg/lightning.svg',
		system: {
			tier: 1,
			school: 'lightning',
			activation: {
				cost: { type: 'action', quantity: 1 },
				targets: { count: 1, attackType: 'range', distance: 12 },
				effects: [
					{
						id: 'bolt',
						type: 'damage',
						formula: '1d6',
						damageType: 'lightning',
						canCrit: true,
						canMiss: true,
						parentNode: null,
						parentContext: null,
						on: {
							hit: [
								{
									id: 'bolthit',
									type: 'damageOutcome',
									outcome: 'fullDamage',
									parentNode: 'bolt',
									parentContext: 'hit',
								},
							],
						},
					},
				],
			},
		},
	},
];

describe('the circle features from the pack', () => {
	let hero: TestActor;
	let worgToken: Token;
	const randomUniform = CONFIG.Dice.randomUniform;

	const costs = () => ({
		mana: hero.system.resources.mana.current,
		beastshift: poolOf(hero, 'Beastshift', 'beastshift'),
		stormWake: poolOf(hero, 'Storm Wake', 'storm-wake'),
		venomousGaze: poolOf(hero, 'Venomous Gaze', 'venomous-gaze'),
		archdruid: poolOf(hero, 'Archdruid', 'archdruid'),
	});

	/** Setup: no Form, full pools, 12 mana, no temp HP, no targets, no windows. */
	async function fresh() {
		await closeWindows();
		await clearTargets();
		const form = actorTransformOf(hero);
		if (form) {
			await form.delete();
			await waitUntil(() => !actorTransformOf(hero), 'no Form');
		}
		await waitUntil(
			() =>
				!(hero.toObject().flags as Record<string, Record<string, unknown>>)?.[game.system.id]
					?.beforeForm,
			'the values from before the Form',
		);
		await stillTokens();
		await hero.update({ 'system.resources.mana.current': 12, 'system.attributes.hp.temp': 0 });
		await setPool(hero, 'Beastshift', 'beastshift', 3);
		await setPool(hero, 'Storm Wake', 'storm-wake', 1);
		await setPool(hero, 'Venomous Gaze', 'venomous-gaze', 1);
		await setPool(hero, 'Archdruid', 'archdruid', 1);
		CONFIG.Dice.randomUniform = () => 0.5;
		await settle(500);
	}

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Circles`);
		hero = await makeHero(
			'Tessa',
			[
				...ACTOR_TRANSFORM_IDS,
				PACK_IDS.climber,
				PACK_IDS.stormWake,
				PACK_IDS.venomousGaze,
				PACK_IDS.swiftshift,
				PACK_IDS.creatureOfTheFey,
				PACK_IDS.stormborn2,
				PACK_IDS.archdruid,
				PACK_IDS.ragingTempest,
			],
			SPELLS,
		);
		await placeHero(scene, hero, 8, 8);
		const worg = await makeMonster('Worg');
		worgToken = (await placeToken(scene, {
			name: `${TEST_PREFIX} Worg`,
			actor: worg as never,
			gx: 8,
			gy: 13,
			disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
			actorLink: true,
		})) as Token;
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		CONFIG.Dice.randomUniform = randomUniform;
		await clearTargets();
		await cleanUp();
		await automationBack();
	});

	test(
		'Storm Wake starts Beast of the Pack, spends 3 mana and its 1/encounter use, and offers a teleport of 12',
		async () => {
			await fresh();
			const before = messageIds();

			await clickUse(hero, 'Storm Wake');
			await confirmUntil(
				() => actorTransformName(hero) === 'Beast of the Pack' && newMessageIds(before).length > 0,
				'the Form and the card of Storm Wake',
			);
			await settle(1500);

			const cards = newMessageIds(before);
			expect(actorTransformName(hero)).toBe('Beast of the Pack');
			expect(costs()).toMatchObject({ mana: 9, beastshift: 3, stormWake: 0 });
			expect(movementOffers().filter(({ card }) => cards.includes(card))).toEqual([
				expect.objectContaining({ kind: 'teleport', spaces: 12, state: 'open' }),
			]);
		},
		LONG,
	);

	test(
		'Venomous Gaze starts Beast of Nightmares and spends 2 mana and its 1/encounter use',
		async () => {
			await fresh();
			await targetByKey(worgToken);
			const before = messageIds();

			await clickUse(hero, 'Venomous Gaze');
			await confirmUntil(
				() =>
					actorTransformName(hero) === 'Beast of Nightmares' && newMessageIds(before).length > 0,
				'the Form and the card of Venomous Gaze',
			);
			await settle(1500);

			expect(actorTransformName(hero)).toBe('Beast of Nightmares');
			expect(costs()).toMatchObject({ mana: 10, beastshift: 3, venomousGaze: 0 });
		},
		LONG,
	);

	test(
		'Swiftshift changes Beast of the Pack to a chosen Direbeast for 1 mana and no charge',
		async () => {
			await fresh();
			await useActorTransform(hero, 'Beast of the Pack');
			await closeWindows();
			const charges = poolOf(hero, 'Beastshift', 'beastshift');
			const choices = openWindows('ChoiceDialog');

			await clickUse(hero, 'Swiftshift');
			await confirmUntil(
				() => openWindows('ChoiceDialog').size > choices.size,
				'the choice of a Form',
				10_000,
			);
			const options = await choose('Fearsome Beast', choices);
			await confirmUntil(
				() => actorTransformName(hero) === 'Fearsome Beast',
				'the Form Fearsome Beast',
			);
			await settle(1500);

			expect(options).toEqual(['Fearsome Beast', 'Beast of Nightmares']);
			expect(costs()).toMatchObject({ mana: 11, beastshift: charges });
			expect(hero.system.attributes.hp.temp).toBe(9);
		},
		LONG,
	);

	test(
		'Creature of the Fey keeps a Form when the hero casts a spell',
		async () => {
			await fresh();
			await useActorTransform(hero, 'Beastshift');
			await closeWindows();

			await cast(hero, MEND);

			expect(actorTransformName(hero)).toBe('Beastshift');
		},
		LONG,
	);

	test(
		'Stormborn (2) puts a free cantrip on the End transformation card, and its button casts it with no mana',
		async () => {
			await fresh();
			await useActorTransform(hero, 'Beastshift');
			const ended = await endActorTransform(hero);
			const endCard = ended.find((id) =>
				(
					game.messages.get(id)?.flags?.[game.system.id] as {
						events?: { action?: { kind?: string } }[];
					}
				)?.events?.some(({ action }) => action?.kind === 'freeUse'),
			);
			expect(endCard).toBeDefined();
			const mana = hero.system.resources.mana.current;

			const used = await castForFree(endCard!, MEND);

			expect(used.options ?? [MEND]).toEqual([MEND]);
			expect(used.state).toBe('used');
			expect(hero.system.resources.mana.current).toBe(mana);
			expect(actorTransformOf(hero)).toBeNull();
		},
		LONG,
	);

	test(
		'Archdruid puts a free spell on the card of a Form, and its button spends the 1/encounter use and no mana',
		async () => {
			await fresh();
			const cards = await useActorTransform(hero, 'Fearsome Beast');
			await closeWindows();
			let startCard: string | undefined;
			for (const id of cards) if ((await freeUseButtons(id)).length) startCard = id;
			expect(startCard).toBeDefined();

			const used = await castForFree(startCard!, MEND);

			expect(used.state).toBe('used');
			expect(costs()).toMatchObject({ mana: 12, archdruid: 0 });
			expect(actorTransformName(hero)).toBe('Fearsome Beast');
		},
		LONG,
	);
});

const SPARK = `${TEST_PREFIX} Spark`;
const GUST = `${TEST_PREFIX} Gust`;
const BREEZE = `${TEST_PREFIX} Breeze`;

/** A cantrip of this school with a damage roll, so its card keeps its roll mode. */
function cantrip(name: string, school: string) {
	return {
		name,
		type: 'spell',
		img: 'icons/svg/wing.svg',
		system: {
			tier: 0,
			school,
			activation: {
				cost: { type: 'action', quantity: 1 },
				targets: { count: 1 },
				effects: [
					{
						id: 'hit',
						type: 'damage',
						formula: '1d4',
						damageType: school,
						canCrit: false,
						canMiss: false,
						parentNode: null,
						parentContext: null,
						on: {},
					},
				],
			},
		},
	};
}

describe('the free use additions of #953', () => {
	let hero: TestActor;
	let heroToken: Token;
	let worgToken: Token;
	const randomUniform = CONFIG.Dice.randomUniform;

	const costs = () => ({
		mana: hero.system.resources.mana.current,
		archdruid: poolOf(hero, 'Archdruid', 'archdruid'),
	});

	/** The free use lines of a card, as the card stores them: their feature and state. */
	const freeUseLines = (cardId: string) =>
		(
			(
				game.messages.get(cardId)?.flags?.[game.system.id] as {
					events?: {
						id: string;
						action?: { kind?: string; state?: string };
						cause?: { data?: { feature?: string } };
					}[];
				}
			)?.events ?? []
		)
			.filter(({ action }) => action?.kind === 'freeUse')
			.map(({ id, action, cause }) => ({
				id,
				feature: cause?.data?.feature ?? '',
				state: action?.state ?? '',
			}));

	/** The button of the free use line of this feature on a card, found by the feature it names. */
	async function lineButton(cardId: string, feature: string) {
		const card = await cardOf(cardId);
		const line = [
			...card.querySelectorAll<HTMLElement>('.nimble-card-events__line[data-event-kind="freeUse"]'),
		].find((each) =>
			clean(each.querySelector('.nimble-card-events__cause')?.textContent ?? '').includes(feature),
		);
		return line?.querySelector<HTMLButtonElement>('button.nimble-card-events__action') ?? null;
	}

	/** The new card that has a free use line of this feature. */
	const cardWithLine = (before: Set<string>, feature: string) =>
		newMessageIds(before).find((id) => freeUseLines(id).some((line) => line.feature === feature));

	/** Clicks the free use button of this feature's line, picks the spell and casts it. */
	async function castFreeFrom(cardId: string, feature: string, spell: string) {
		const line = freeUseLines(cardId).find((each) => each.feature === feature)!;
		const button = await lineButton(cardId, feature);
		const opened = openWindows('ChoiceDialog');
		const before = messageIds();
		await press(button, `the ${feature} button`);
		const newChoice = () => appNamed('ChoiceDialog').some(({ element }) => !opened.has(element));
		const useWindow = () =>
			apps().some(
				(app) =>
					USE_WINDOWS.test(app.constructor.name) &&
					!!app.element?.isConnected &&
					!confirmed.has(app.element),
			);
		await waitUntil(() => newChoice() || useWindow(), 'a choice or a cast window');
		const options = newChoice() ? await choose(spell, opened) : null;
		const state = () => freeUseLines(cardId).find((each) => each.id === line.id)?.state;
		await confirmUntil(() => state() === 'used', `the free ${spell}`);
		await settle(1500);
		await closeWindows();
		const cast = [...game.messages.contents, ...inlineUses(cardId)].find(
			(message) =>
				!before.has(message.id!) && (message.system as { spellName?: string }).spellName === spell,
		);
		return { options, state: state(), cast };
	}

	/** The Inline Uses that a card holds, as the system lists them. */
	const inlineUses = (cardId: string) =>
		Object.entries(
			((game.messages.get(cardId)?.flags?.[game.system.id] as { inlineUses?: object })
				?.inlineUses ?? {}) as Record<string, ChatMessage>,
		).map(([id, use]) => ({ ...use, id }) as ChatMessage);

	/** Setup: no Form, no combat, a full Archdruid use, 12 mana and 30 HP. */
	async function fresh() {
		await closeWindows();
		await clearTargets();
		for (const combat of [...game.combats]) {
			if (combat.scene?.name?.startsWith(TEST_PREFIX)) await combat.delete();
		}
		const form = actorTransformOf(hero);
		if (form) {
			await form.delete();
			await waitUntil(() => !actorTransformOf(hero), 'no Form');
		}
		await waitUntil(
			() =>
				!(hero.toObject().flags as Record<string, Record<string, unknown>>)?.[game.system.id]
					?.beforeForm,
			'the values from before the Form',
		);
		await stillTokens();
		await hero.update({
			'system.resources.mana.current': 12,
			'system.attributes.hp.value': 30,
			'system.attributes.hp.temp': 0,
		});
		for (const status of [...hero.statuses]) {
			await (hero as unknown as Actor)
				.toggleStatusEffect(status, { active: false })
				.catch(() => undefined);
		}
		await waitUntil(() => hero.statuses.size === 0, 'no conditions');
		await setPool(hero, 'Beastshift', 'beastshift', 3);
		await setPool(hero, 'Archdruid', 'archdruid', 1);
		CONFIG.Dice.randomUniform = () => 0.5;
		await settle(500);
	}

	/** Setup: a started combat on the hero's turn. */
	async function heroTurn() {
		const scene = canvas.scene!;
		const combat = (await Combat.create({ scene: scene.id, active: true } as Combat.CreateData))!;
		await combat.createEmbeddedDocuments('Combatant', [
			{
				actorId: hero.id,
				tokenId: heroToken.id,
				sceneId: scene.id,
				type: 'character',
				initiative: 20,
			},
			{
				actorId: worgToken.actorId,
				tokenId: worgToken.id,
				sceneId: scene.id,
				type: 'npc',
				initiative: 1,
			},
		] as never);
		await combat.startCombat();
		await combat.update({ turn: combat.turns.findIndex((each) => each.actorId === hero.id) });
		await closeCombatPanel();
		await settle(800);
	}

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Additions`);
		hero = await makeHero(
			'Wren',
			[
				...ACTOR_TRANSFORM_IDS,
				PACK_IDS.masterOfStorms,
				PACK_IDS.stormborn2,
				PACK_IDS.archdruid,
				PACK_IDS.ragingTempest,
			],
			[...SPELLS, cantrip(SPARK, 'lightning'), cantrip(GUST, 'wind'), cantrip(BREEZE, 'wind')],
		);
		heroToken = await placeHero(scene, hero, 8, 8);
		const worg = await makeMonster('Worg');
		worgToken = (await placeToken(scene, {
			name: `${TEST_PREFIX} Worg`,
			actor: worg as never,
			gx: 8,
			gy: 13,
			disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
			actorLink: true,
		})) as Token;
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		CONFIG.Dice.randomUniform = randomUniform;
		await clearTargets();
		await cleanUp();
		await automationBack();
	});

	test(
		'Raging Tempest: after a Lightning crit this turn, the list has only known schools not cast this turn, at the roll mode of the crit',
		async () => {
			await fresh();
			await heroTurn();
			await targetByKey(worgToken);
			const queue = [0.99, 0.01];
			CONFIG.Dice.randomUniform = () => queue.shift() ?? 0.5;

			const before = messageIds();
			const sheet = await openSheet(hero, 'Spells');
			await press(sheet.querySelector(`button[aria-label="Cast ${BOLT}"]`), `Cast ${BOLT}`);
			const window = await nextWindow('SpellUpcastDialog');
			const slider = window.element.querySelector<HTMLElement>('.roll-mode [role=slider]');
			await press(slider, 'the roll mode');
			await input([{ press: 'ArrowRight' }]);
			await settle(300);
			await press(footButtons(window).at(-1), 'Cast');
			await waitUntil(() => !!spellCard(before, BOLT), `the card of ${BOLT}`);
			await settle(1500);
			await closeWindows();
			await clearTargets();
			CONFIG.Dice.randomUniform = () => 0.5;
			const bolt = spellCard(before, BOLT)!;
			const boltMode = (bolt.rolls[0] as unknown as { options: { rollMode: number } }).options
				.rollMode;
			expect((bolt.system as { isCritical?: boolean }).isCritical).toBe(true);
			expect(boltMode).toBe(1);

			const used = await castFreeFrom(bolt.id!, 'Raging Tempest', GUST);

			expect(used.options).toEqual([
				expect.stringContaining(BREEZE),
				expect.stringContaining(GUST),
			]);
			expect(used.state).toBe('used');
			expect(hero.system.resources.mana.current).toBe(11);
			const gustRoll = (used.cast?.rolls?.[0] ?? null) as unknown as string | Roll | null;
			const gustMode =
				typeof gustRoll === 'string'
					? (JSON.parse(gustRoll) as { options: { rollMode: number } }).options.rollMode
					: (gustRoll as unknown as { options: { rollMode: number } } | null)?.options.rollMode;
			expect(gustMode).toBe(boltMode);
		},
		LONG,
	);

	test(
		'Stormborn (2) offers its cantrip when a spell cast ends Beastshift',
		async () => {
			await fresh();
			await useActorTransform(hero, 'Beastshift');
			await closeWindows();
			const before = messageIds();

			await cast(hero, MEND);
			await waitUntil(() => !actorTransformOf(hero), 'the end of Beastshift by the cast');
			await waitUntil(() => !!cardWithLine(before, 'Stormborn (2)'), 'the Stormborn (2) line');
			const used = await castFreeFrom(
				cardWithLine(before, 'Stormborn (2)')!,
				'Stormborn (2)',
				GUST,
			);

			expect(used.state).toBe('used');
			expect(used.options).toContainEqual(expect.stringContaining(GUST));
			expect(hero.system.resources.mana.current).toBe(12);
		},
		LONG,
	);

	test(
		'Stormborn (2) offers its cantrip when Beastshift ends at 0 HP',
		async () => {
			await fresh();
			await useActorTransform(hero, 'Beastshift');
			await closeWindows();
			const before = messageIds();

			// Setup of the damage: the end of the Form and the line are the system's.
			await hero.update({ 'system.attributes.hp.value': 0 });
			await waitUntil(() => !actorTransformOf(hero), 'the end of Beastshift at 0 HP');
			await waitUntil(() => !!cardWithLine(before, 'Stormborn (2)'), 'the Stormborn (2) line');

			expect(freeUseLines(cardWithLine(before, 'Stormborn (2)')!)).toContainEqual(
				expect.objectContaining({ feature: 'Stormborn (2)', state: 'waiting' }),
			);
		},
		LONG,
	);

	test(
		'Archdruid offers a free spell on entering and on leaving a form, once per encounter',
		async () => {
			await fresh();
			const started = new Set(messageIds());
			await useActorTransform(hero, 'Fearsome Beast');
			await closeWindows();
			const enterCard = cardWithLine(started, 'Archdruid');
			expect(enterCard).toBeDefined();

			const entered = await castFreeFrom(enterCard!, 'Archdruid', MEND);
			expect(entered.state).toBe('used');
			expect(costs()).toMatchObject({ mana: 12, archdruid: 0 });

			const ended = new Set(messageIds());
			await endActorTransform(hero);
			const leaveCard = cardWithLine(ended, 'Archdruid');
			expect(leaveCard).toBeDefined();
			const line = [
				...(await cardOf(leaveCard!)).querySelectorAll('.nimble-card-events__line'),
			].find((each) => (each.textContent ?? '').includes('Archdruid'));
			expect(await lineButton(leaveCard!, 'Archdruid')).toBeNull();
			expect(clean(line?.querySelector('[role=status]')?.textContent ?? '')).not.toBe('');

			// A new encounter refills the use.
			await setPool(hero, 'Archdruid', 'archdruid', 1);
			await useActorTransform(hero, 'Beastshift');
			await closeWindows();
			const left = new Set(messageIds());
			await endActorTransform(hero);
			const leftCard = cardWithLine(left, 'Archdruid');
			const leaving = await castFreeFrom(leftCard!, 'Archdruid', MEND);

			expect(leaving.state).toBe('used');
			expect(costs()).toMatchObject({ mana: 12, archdruid: 0 });
		},
		LONG,
	);

	/** Setup: a feature with a step button that casts a copy of Flame Dart, which the hero does not have. */
	async function dartTrick(name: string, freeOf: string[]) {
		const pack = game.packs.get(`${game.system.id}.nimble-spells`)!;
		const dart = (await pack.getDocument('VEWU8TrhUO8uzW3g')) as Item;
		const [feature] = (await hero.createEmbeddedDocuments('Item', [
			{
				name: `${TEST_PREFIX} ${name}`,
				type: 'feature',
				img: 'icons/svg/fire.svg',
				system: {
					activation: {
						cost: { type: 'action', quantity: 1 },
						effects: [
							{
								id: 'castdart',
								type: 'useItem',
								items: [
									{ identifier: 'flame-dart', name: dart.name, img: dart.img, uuid: dart.uuid },
								],
								when: 'button',
								text: '',
								freeOf,
								noTempHp: false,
								notCurrentForm: false,
								copyIfNotOwned: true,
								parentContext: null,
								parentNode: null,
							},
						],
					},
				},
			},
		])) as Item[];
		return feature;
	}

	/** Uses the feature, clicks Use on its step, and gives the casts of Flame Dart. */
	async function castDartFromStep(feature: Item) {
		const before = messageIds();
		await clickUse(hero, feature.name!);
		await confirmUntil(() => newMessageIds(before).length > 0, 'the card of the feature');
		await settle(1000);
		await closeWindows();
		const [featureCard] = newMessageIds(before);
		const card = await cardOf(featureCard);
		const spells = messageIds();
		await press(buttonIn(card, 'Use'), 'Use on the step');
		await confirmUntil(
			() => !!spellCard(spells, 'Flame Dart') || inlineUses(featureCard).length > 0,
			'the cast of the copy',
		);
		await settle(1500);
		await closeWindows();
		return [
			...newMessageIds(spells).map((id) => game.messages.get(id)!),
			...inlineUses(featureCard),
		].filter((message) => (message.system as { spellName?: string }).spellName === 'Flame Dart');
	}

	test(
		'a Use an Item step casts a copy of a compendium spell the hero does not have; the sheet does not change',
		async () => {
			await fresh();
			const feature = await dartTrick('Free Dart Trick', ['action', 'mana']);
			const items = hero.items.contents.map(({ name }) => name).sort();

			expect(await castDartFromStep(feature)).toHaveLength(1);
			expect(hero.items.contents.map(({ name }) => name).sort()).toEqual(items);
			expect(hero.system.resources.mana.current).toBe(12);
		},
		LONG,
	);

	test(
		'in combat, the cast of a copy that is not free of the action spends the action of the spell',
		async () => {
			await fresh();
			await heroTurn();
			const combatant = game.combat!.combatants.find(({ actorId }) => actorId === hero.id)!;
			await combatant.update({ 'system.actions.base.current': 3 } as never);
			const actions = () =>
				(combatant.system as unknown as { actions: { base: { current: number } } }).actions.base
					.current;
			const feature = await dartTrick('Dart Trick', ['mana']);

			expect(await castDartFromStep(feature)).toHaveLength(1);
			expect(actions()).toBe(1);
		},
		LONG,
	);

	test(
		'a Use an Item step with a spell the player chooses lists only known schools not cast this turn',
		async () => {
			await fresh();
			await heroTurn();
			await cast(hero, SPARK);
			const [feature] = (await hero.createEmbeddedDocuments('Item', [
				{
					name: `${TEST_PREFIX} Cantrip Trick`,
					type: 'feature',
					img: 'icons/svg/wing.svg',
					system: {
						activation: {
							cost: { type: 'action', quantity: 1 },
							effects: [
								{
									id: 'pickcantrip',
									type: 'useItem',
									items: [],
									spellTiers: { lowest: 0, highest: 0 },
									spellSchools: { known: true, notCastThisTurn: true },
									when: 'button',
									text: '',
									freeOf: ['action', 'mana'],
									noTempHp: false,
									notCurrentForm: false,
									parentContext: null,
									parentNode: null,
								},
							],
						},
					},
				},
			])) as Item[];
			const before = messageIds();
			await clickUse(hero, feature.name!);
			await confirmUntil(() => newMessageIds(before).length > 0, 'the card of the feature');
			await settle(1000);
			await closeWindows();
			const [featureCard] = newMessageIds(before);
			const card = await cardOf(featureCard);
			const opened = openWindows('ChoiceDialog');
			await press(buttonIn(card, 'Use'), 'Use on the step');

			const options = await choose(GUST, opened);
			const stepUsed = () =>
				(
					game.messages.get(featureCard)?.flags?.[game.system.id] as {
						usedItemSteps?: Record<string, boolean>;
					}
				)?.usedItemSteps?.pickcantrip === true;
			await confirmUntil(stepUsed, `the cast of ${GUST}`);
			await settle(1000);
			await closeWindows();

			expect(options).toEqual([expect.stringContaining(BREEZE), expect.stringContaining(GUST)]);
			expect(
				inlineUses(featureCard).map((use) => (use.system as { spellName?: string }).spellName),
			).toEqual([GUST]);
		},
		LONG,
	);
});

describe('Windborne Protector', () => {
	let hero: TestActor;
	let bramToken: Token;
	let ogre: TestActor;
	let combat: Combat;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await automationOn();
		const scene = await createViewedTestScene(`${TEST_PREFIX} Windborne`);
		hero = await makeHero('Tessa', [...ACTOR_TRANSFORM_IDS, PACK_IDS.windborneProtector]);
		const bram = await makeHero('Bram', []);
		await bram.update({ ownership: { default: 0 } });
		ogre = await makeMonster('Ogre', {
			system: { attributes: { hp: { value: 60, max: 60, temp: 0 } } },
		});
		await ogre.createEmbeddedDocuments('Item', [
			{
				name: `${TEST_PREFIX} Claw`,
				type: 'monsterFeature',
				system: {
					activation: {
						cost: { type: 'action', quantity: 1 },
						targets: { attackType: 'reach', count: 1, distance: 1 },
						effects: [
							{
								id: 'claw',
								type: 'damage',
								formula: '1d8+4',
								damageType: 'slashing',
								canCrit: false,
								canMiss: true,
								parentNode: null,
								parentContext: null,
								on: {
									hit: [
										{
											id: 'clawhit',
											type: 'damageOutcome',
											outcome: 'fullDamage',
											parentNode: 'claw',
											parentContext: 'hit',
										},
									],
								},
							},
						],
					},
				},
			},
		]);
		const tessaToken = await placeHero(scene, hero, 6, 6);
		bramToken = await placeHero(scene, bram, 10, 6);
		const ogreToken = await placeToken(scene, {
			name: ogre.name,
			actor: ogre as never,
			gx: 11,
			gy: 6,
			disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
			actorLink: true,
		});
		combat = (await Combat.create({ scene: scene.id, active: true } as never))!;
		await combat.createEmbeddedDocuments(
			'Combatant',
			[tessaToken, bramToken, ogreToken].map((each) => ({
				tokenId: each.id,
				sceneId: scene.id,
				actorId: each.actor!.id,
				type: each.actor!.type,
				initiative: each.actor!.type === 'npc' ? 20 : 10,
			})) as never,
		);
		await combat.startCombat();
		await settle(1500);
		for (const combatant of combat.combatants) {
			if (combatant.actor?.type === 'character') {
				await combatant.update({ 'system.actions.base.current': 3 } as never);
			}
		}
		const ogreTurn = combat.turns.findIndex((each) => each.actor?.type === 'npc');
		if (combat.turn !== ogreTurn) await combat.update({ turn: ogreTurn });
		await settle(1000);
		await closeCombatPanel();
		await closeWindows();
	}, LONG);

	afterAll(async () => {
		await clearTargets();
		await cleanUp();
		await automationBack();
	});

	test(
		'is a row of the Defend window on an attack card, and it starts Fearsome Beast for 2 mana, an action and its 1/encounter use',
		async () => {
			const before = messageIds();
			placeableOf(bramToken).setTarget(true, { releaseOthers: true });
			const claw = ogre.items.getName(`${TEST_PREFIX} Claw`) as unknown as {
				activate(options: object): Promise<unknown>;
			};
			await claw.activate({ fastForward: true, primaryDieValue: 7 });
			await clearTargets();
			await waitUntil(() => newMessageIds(before).length > 0, 'the attack card');
			const [attackId] = newMessageIds(before);
			const tessa = () => combat.combatants.find(({ actorId }) => actorId === hero.id)!;
			const choices = openWindows('ChoiceDialog');

			const card = await cardOf(attackId!);
			await waitUntil(
				() =>
					[...card.querySelectorAll('button.nimble-defend__hero')].some((button) =>
						(button.textContent ?? '').includes(hero.name),
					),
				"Tessa's Defend button",
			);
			await press(
				[...card.querySelectorAll('button.nimble-defend__hero')].find((button) =>
					(button.textContent ?? '').includes(hero.name),
				),
				"Tessa's Defend button",
			);
			const window = await nextWindow('ChoiceDialog', choices);
			await tick(window.element, 'Windborne Protector');
			await press(footButtons(window).at(-1), 'the last button of the Defend window');
			await confirmUntil(
				() => actorTransformName(hero) === 'Fearsome Beast',
				'the Form Fearsome Beast',
			);
			await settle(2000);

			const actions = (
				tessa().system as unknown as {
					actions: { pendingDelta?: number; heroic?: Record<string, boolean> };
				}
			).actions;
			expect({
				form: actorTransformName(hero),
				mana: hero.system.resources.mana.current,
				windborne: poolOf(hero, 'Windborne Protector', 'windborne-protector'),
				beastshift: poolOf(hero, 'Beastshift', 'beastshift'),
				nextTurnActions: actions.pendingDelta,
				interpose: actions.heroic?.interposeAvailable,
				defend: actions.heroic?.defendAvailable,
			}).toEqual({
				form: 'Fearsome Beast',
				mana: 10,
				windborne: 0,
				beastshift: 3,
				nextTurnActions: -1,
				interpose: false,
				defend: false,
			});
		},
		LONG,
	);
});
