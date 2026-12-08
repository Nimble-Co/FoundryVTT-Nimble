/**
 * Transformations by hand on live Foundry V14.
 *
 * The drop on a sheet, the Transform window and End transformation are DOM events on the controls
 * that a player uses. The API only makes documents, changes the data of a token and reads results.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import {
	attackFeatureData,
	clearTargets,
	createViewedTestScene,
	getRuleAutomationEnabled,
	importPackItem,
	messageFromFlow,
	messageNode,
	placeToken,
	purgeTestDocuments,
	setRuleAutomationEnabled,
	targetToken,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Transformation';
const HERO_ART = 'icons/svg/cowled.svg';
const WORG_ART = 'icons/svg/pawprint.svg';
const OWL_ART = 'icons/svg/wing.svg';
const BEAR_ART = 'icons/svg/bones.svg';

interface SheetApp {
	element: HTMLElement;
	render(options: object): Promise<unknown>;
	close(): Promise<unknown>;
}

interface TestActor {
	id: string;
	uuid: string;
	name: string;
	img: string;
	sheet: SheetApp;
	effects: { size: number } & Iterable<TestEffect>;
	items: Iterable<{ name: string }>;
	system: object;
	overrides: object;
	toObject(source?: boolean): Record<string, unknown>;
	update(changes: object): Promise<unknown>;
	createEmbeddedDocuments(
		type: 'Item' | 'ActiveEffect',
		data: object[],
	): Promise<{ use?(o?: object): unknown }[]>;
	activateItem(id: string, options?: object): Promise<unknown>;
	toggleStatusEffect(id: string, options?: object): Promise<unknown>;
	delete(): Promise<unknown>;
	applyDamage(damage: number): Promise<unknown>;
	applyHealing(healing: number): Promise<unknown>;
	setCurrentHP(value: number): Promise<unknown>;
	statuses: Set<string>;
	reset(): void;
}

interface TestEffect {
	id: string;
	name: string;
	active: boolean;
	system: { form?: object | null };
	update(changes: object): Promise<unknown>;
}

interface Place {
	x: number;
	y: number;
	width: number;
	height: number;
}

type Token = TokenDocument & {
	overrides: object;
	_source: Place & {
		name: string;
		flags: object;
		delta: Record<string, unknown> | null;
		_movementHistory: Place[];
	};
};

const text = (key: string) => game.i18n.localize(key);
const actorOf = (token: TokenDocument) => token.actor as unknown as TestActor;

async function makeActor(name: string, type: string, art: string, data: object = {}) {
	return (await Actor.create({
		name: `${TEST_PREFIX} ${name}`,
		type,
		img: art,
		prototypeToken: { texture: { src: art } },
		...data,
	} as never)) as unknown as TestActor;
}

function openWindow() {
	return [...foundry.applications.instances.values()].find(
		(app) => app.constructor.name === 'ChoiceDialog',
	) as unknown as SheetApp | undefined;
}

function click(root: HTMLElement, label: string) {
	const button = [...root.querySelectorAll('button')].find((each) =>
		[each.textContent?.trim(), each.getAttribute('aria-label')].includes(label),
	);
	if (!button) throw new Error(`no "${label}" button`);
	button.click();
}

const isActorTransformed = (actor: TestActor) =>
	[...actor.effects].some(({ system }) => system.form);

/** While a token animates, core puts the values from between the start and the end on it. */
const stillTokens = () =>
	waitFor(
		() =>
			canvas.tokens!.placeables.every(
				(token) =>
					!(token as unknown as { animationContexts: Map<string, unknown> }).animationContexts.size,
			),
		'the animations of the tokens',
	);

/** The label of a box in the Numbers part, such as "Keep: Armor". */
const box = (kind: 'keepRow' | 'higherRow', row: string) =>
	game.i18n.format(`NIMBLE.transformation.numbers.${kind}`, {
		row: text(`NIMBLE.transformation.numbers.rows.${row}`),
	});

/** Clicks the control of the label with this text: a switch of the HP part, or a box. */
async function clickLabel(root: HTMLElement, label: string) {
	const find = () =>
		[...root.querySelectorAll('label')].find((each) => each.textContent?.trim() === label);
	await waitFor(() => !!find(), label);
	const found = find()!;
	const input = found.htmlFor
		? document.getElementById(found.htmlFor)
		: found.querySelector('input');
	if (!input) throw new Error(`no control for "${label}"`);
	input.click();
}

/**
 * Drops the creature on the sheet of the actor, then clicks Transform. Under Advanced, it first
 * clicks the name of the Form, each box in the Numbers part, each switch of the HP part and each
 * box of the part "When the transformation ends".
 */
async function transform(
	actor: TestActor,
	creature: TestActor,
	{
		name,
		boxes = [],
		switches = [],
		atEnd = [],
	}: { name?: string; boxes?: string[]; switches?: string[]; atEnd?: string[] } = {},
) {
	await waitFor(() => !openWindow(), 'the last Transform window to close');
	await actor.sheet.render({ force: true });
	await waitFor(() => !!actor.sheet.element, 'the sheet');
	const dataTransfer = new DataTransfer();
	dataTransfer.setData('text/plain', JSON.stringify({ type: 'Actor', uuid: creature.uuid }));
	const target = actor.sheet.element.querySelector('.window-content') ?? actor.sheet.element;
	target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
	await waitFor(() => !!openWindow()?.element?.querySelector('button'), 'the Transform window');
	const window = openWindow()!.element;
	if (name || boxes.length || switches.length || atEnd.length) {
		click(window, text('NIMBLE.transformation.advanced'));
	}
	if (name) {
		await waitFor(() => window.textContent!.includes(name), `the name ${name}`);
		click(window, name);
	}
	for (const label of boxes) {
		await waitFor(() => !!window.querySelector(`input[aria-label="${label}"]`), label);
		window.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!.click();
	}
	for (const label of [...switches, ...atEnd]) await clickLabel(window, label);
	click(window, text('NIMBLE.transformation.transform'));
	await waitFor(() => isActorTransformed(actor), 'the Form');
	await stillTokens();
}

/** Clicks End transformation on the sheet. */
async function endActorTransformation(actor: TestActor) {
	const form = [...actor.effects].find(({ active, system }) => active && system.form)?.id;
	await actor.sheet.render({ force: true });
	const label = text('NIMBLE.transformation.end');
	await waitFor(() => actor.sheet.element.textContent!.includes(label), label);
	click(actor.sheet.element, label);
	await waitFor(() => ![...actor.effects].some(({ id }) => id === form), 'the end of the Form');
	await stillTokens();
	await actor.sheet.close();
}

/** The stored place and size of a token. */
function placeOf({ _source: { x, y, width, height } }: Token): Place {
	return { x, y, width, height };
}

/** A token of 1 by 1 space at this place, as a creature of 0.5 by 0.5. */
const tiny = ({ x, y }: Place): Place => ({ x: x + 25, y: y + 25, width: 0.5, height: 0.5 });

/** Waits for the size that the Form or its end gives. */
const sized = async (token: Token, width: number) => {
	await waitFor(() => token._source.width === width, `a token of ${width} spaces`);
	await stillTokens();
};

/** The stored and the prepared data of an actor and its token. */
function dataOf(token: Token) {
	const plain = (data: Record<string, unknown>) => {
		const { _stats, ...rest } = data;
		return rest;
	};
	const actor = actorOf(token);
	return JSON.parse(
		JSON.stringify({
			actor: plain(actor.toObject()),
			shown: [actor.name, actor.img, actor.toObject(false).system, actor.overrides],
			token: plain(token.toObject() as never),
			shownToken: [plain(token.toObject(false) as never), token.overrides],
		}),
	);
}

describe('a transformation by hand', () => {
	let hero: TestActor;
	let owl: TestActor;
	let heroToken: Token;
	let worgToken: Token;
	let otherWorg: Token;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		const scene = await createViewedTestScene(`${TEST_PREFIX} Scene`);
		hero = await makeActor('Hero', 'character', HERO_ART);
		const worg = await makeActor('Worg', 'npc', WORG_ART);
		owl = await makeActor('Owl', 'npc', OWL_ART, {
			system: { attributes: { sizeCategory: 'tiny' } },
			prototypeToken: { texture: { src: OWL_ART }, width: 0.5, height: 0.5, depth: 0.5 },
		});
		const place = (name: string, actor: TestActor, gx: number, actorLink: boolean) =>
			placeToken(scene, {
				name: `${TEST_PREFIX} ${name}`,
				actor: actor as never,
				gx,
				gy: 5,
				disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
				actorLink,
			});
		heroToken = (await place('Hero', hero, 5, true)) as Token;
		worgToken = (await place('Worg', worg, 8, false)) as Token;
		otherWorg = (await place('Worg 2', worg, 11, false)) as Token;
		await heroToken.update({ texture: { src: HERO_ART } });
		for (const token of [worgToken, otherWorg]) await token.update({ texture: { src: WORG_ART } });
		for (const token of [heroToken, worgToken]) actorOf(token).reset();
	});

	afterAll(async () => {
		await clearTargets();
		await openWindow()?.close();
		for (const combat of [...game.combats]) {
			if (combat.scene?.name?.startsWith(TEST_PREFIX)) await combat.delete();
		}
		await purgeTestDocuments(TEST_PREFIX);
	});

	test('gives a hero and its token the look of the creature, then restores all data', async () => {
		const before = dataOf(heroToken);

		await transform(hero, owl);

		expect(hero.img).toBe(OWL_ART);
		expect(heroToken.overrides).toMatchObject({ texture: { src: OWL_ART } });
		expect(dataOf(heroToken).actor.img).toBe(HERO_ART);

		await endActorTransformation(hero);

		expect(dataOf(heroToken)).toEqual(before);
	});

	test('changes one unlinked token, and no update stores the name of the Form', async () => {
		const actor = actorOf(worgToken);
		const { name } = actor;
		const other = dataOf(otherWorg);
		const before = dataOf(worgToken);
		const stored = () => [
			actor.toObject().name,
			worgToken._source.name,
			worgToken._source.delta?.name ?? null,
		];
		const own = stored();

		await transform(actor, owl, { name: `${name} (${owl.name})` });

		expect(actor.name).toBe(`${name} (${owl.name})`);
		expect(worgToken.name).toBe(`${before.token.name} (${owl.name})`);
		expect(stored()).toEqual(own);
		expect(dataOf(otherWorg)).toEqual(other);

		const [item] = await actor.createEmbeddedDocuments('Item', [attackFeatureData('Bite')]);
		await actor.update({ 'system.attributes.hp.temp': 3 });
		await actor.toggleStatusEffect('prone', { active: true });
		await actor.toggleStatusEffect('prone', { active: false });
		await (item as unknown as { delete(): Promise<unknown> }).delete();
		await actor.update({ 'system.attributes.hp.temp': 0 });
		expect(stored()).toEqual(own);

		await endActorTransformation(actor);

		expect(stored()).toEqual(own);
		expect([actor.name, worgToken.name]).toEqual([before.shown[0], before.token.name]);
		expect(worgToken.overrides).toEqual({});
	});

	test('gives the combatant of a token its look, and then its own look again', async () => {
		const combat = (await Combat.create({
			active: true,
			scene: worgToken.parent!.id,
		} as Combat.CreateData))!;
		await TokenDocument.implementation.createCombatants([worgToken as never], { combat });
		const look = () => {
			const combatant = combat.combatants.find(({ tokenId }) => tokenId === worgToken.id);
			return [combatant?.name, combatant?.img];
		};
		const own = look();

		await transform(actorOf(worgToken), owl, { name: owl.name });
		expect(look()).toEqual([owl.name, OWL_ART]);

		await endActorTransformation(actorOf(worgToken));
		expect(look()).toEqual(own);
		await combat.delete();
	});

	test('keeps the cards from before and from the Form as they were', async () => {
		const [attack] = (await actorOf(worgToken).createEmbeddedDocuments('Item', [
			attackFeatureData(`${TEST_PREFIX} Bite`),
		])) as unknown as { id: string }[];
		const attackHero = async () => {
			await targetToken(heroToken);
			const card = await messageFromFlow('feature', () =>
				actorOf(worgToken).activateItem(attack.id, { fastForward: true }),
			);
			await clearTargets();
			return card!.id!;
		};
		const targetOf = (id: string) => {
			const row = messageNode(id)?.querySelector('.nimble-target-list > li');
			return [
				row?.querySelector('.nimble-target-name')?.textContent?.trim(),
				row?.querySelector('img')?.getAttribute('src'),
			];
		};
		const own = [hero.name, HERO_ART];

		const first = await attackHero();
		await waitFor(() => !!targetOf(first)[0], 'the target of the first card');
		expect(targetOf(first)).toEqual(own);

		await transform(hero, owl, { name: `${hero.name} (${owl.name})` });
		const form = [hero.name, OWL_ART];
		const second = await attackHero();
		await waitFor(() => !!targetOf(second)[0], 'the target of the second card');
		expect(targetOf(second)).toEqual(form);

		const draw = async () => {
			for (const id of [first, second]) {
				await ui.chat!.updateMessage(game.messages.get(id)! as never);
			}
			await waitFor(() => !!targetOf(first)[0] && !!targetOf(second)[0], 'both cards');
		};
		await draw();
		expect([targetOf(first), targetOf(second)]).toEqual([own, form]);

		await endActorTransformation(hero);
		await draw();
		expect([targetOf(first), targetOf(second)]).toEqual([own, form]);
	});

	test('changes the size of a token around its centre, and then gives the same token back', async () => {
		const before = dataOf(heroToken);
		const own = placeOf(heroToken);

		await transform(hero, owl);
		await sized(heroToken, 0.5);

		expect(placeOf(heroToken)).toEqual(tiny(own));
		expect(hero.system).toMatchObject({ attributes: { sizeCategory: 'tiny' } });
		expect((hero as unknown as { tags: Set<string> }).tags).toContain('self:size:tiny');

		await endActorTransformation(hero);
		await sized(heroToken, 1);

		expect(dataOf(heroToken)).toEqual(before);
	});

	test('keeps a change of size out of the recorded movement and the undo of a move', async () => {
		const combat = (await Combat.create({
			active: true,
			scene: heroToken.parent!.id,
		} as Combat.CreateData))!;
		await TokenDocument.implementation.createCombatants([heroToken as never], { combat });
		await combat.startCombat();
		const start = placeOf(heroToken);
		await heroToken.move({ x: start.x, y: start.y + 200 } as never);
		const history = canvas.tokens!.history.length;
		const spaces = () => heroToken.measureMovementPath(heroToken.movementHistory as never).spaces;
		await waitFor(() => spaces() === 2, 'a move of 2 spaces');
		const path = structuredClone(heroToken._source._movementHistory);

		await transform(hero, owl);
		await sized(heroToken, 0.5);

		expect(spaces()).toBe(2);
		expect(heroToken._source._movementHistory.map(({ width }) => width)).toEqual(
			path.map(() => 0.5),
		);
		expect(canvas.tokens!.history).toHaveLength(history);

		await (canvas.tokens as unknown as { undoHistory(): Promise<unknown> }).undoHistory();
		await waitFor(() => heroToken._source.y === start.y + 25, 'the undo of the move');
		expect(placeOf(heroToken)).toEqual(tiny(start));

		await endActorTransformation(hero);
		await sized(heroToken, 1);
		expect(placeOf(heroToken)).toEqual(start);
		await combat.delete();
	});

	test('keeps only the own Form of an unlinked token, then gives it the Form of its base actor', async () => {
		const worg = worgToken.baseActor as unknown as TestActor;
		const own = [placeOf(worgToken), placeOf(otherWorg)];
		const large = await makeActor('Bear', 'npc', BEAR_ART, {
			prototypeToken: { texture: { src: BEAR_ART }, width: 2, height: 2, depth: 2 },
		});

		await transform(actorOf(worgToken), large);
		await sized(worgToken, 2);
		await transform(worg, owl);
		await sized(otherWorg, 0.5);
		expect(worgToken._source.width).toBe(2);
		expect(worgToken.overrides).toMatchObject({ texture: { src: BEAR_ART } });

		await endActorTransformation(actorOf(worgToken));
		await sized(worgToken, 0.5);
		expect(worgToken.overrides).toMatchObject({ texture: { src: OWL_ART } });

		await endActorTransformation(worg);
		await sized(worgToken, 1);
		await sized(otherWorg, 1);
		expect([placeOf(worgToken), placeOf(otherWorg)]).toEqual(own);
		expect([worgToken._source.flags, otherWorg._source.flags]).toEqual([{}, {}]);
	});

	test('gives a new token the size of the Form, and then the size of the prototype token', async () => {
		await transform(hero, owl);
		const [made] = (await heroToken.parent!.createEmbeddedDocuments('Token', [
			{ actorId: hero.id, actorLink: true, name: `${TEST_PREFIX} New`, x: 300, y: 300 },
		] as never)) as unknown as Token[];

		expect(placeOf(made)).toEqual({ x: 325, y: 325, width: 0.5, height: 0.5 });

		await endActorTransformation(hero);
		await sized(made, 1);
		expect(placeOf(made)).toEqual({ x: 300, y: 300, width: 1, height: 1 });
		await made.delete();
	});

	/** The effect of the Form, and the data that makes an item or an effect a part of it. */
	function actorTransformOf(actor: TestActor) {
		const effect = [...actor.effects].find(({ system }) => system.form)!;
		return { effect, part: { flags: { [game.system.id]: { form: effect.id } } } };
	}
	const names = (documents: Iterable<{ name: string }>) =>
		[...documents].map(({ name }) => name).filter((name) => name.startsWith(TEST_PREFIX));

	/** Core keeps an effect with no time from expiring. */
	test.each([
		['turns its effect off', {}, { disabled: true }],
		[
			'makes its effect expire',
			{ duration: { expiry: 'turnStart' } },
			{ duration: { expired: true } },
		],
	])('ends the Form, and deletes its effect, when the user %s', async (_way, timed, changes) => {
		const before = dataOf(heroToken);
		await transform(hero, owl);
		await sized(heroToken, 0.5);
		await actorTransformOf(hero).effect.update(timed);

		await actorTransformOf(hero).effect.update(changes);

		await waitFor(() => !isActorTransformed(hero), 'the effect to go');
		await sized(heroToken, 1);
		expect(dataOf(heroToken)).toEqual(before);
	});

	test('ends the Form when the item that gave it is deleted, as for other effects', async () => {
		const before = dataOf(heroToken);
		const [charm] = (await hero.createEmbeddedDocuments('Item', [
			{ name: `${TEST_PREFIX} Charm`, type: 'object' },
		])) as unknown as { uuid: string; delete(): Promise<unknown> }[];
		await transform(hero, owl);
		await actorTransformOf(hero).effect.update({ origin: charm.uuid });

		await charm.delete();

		await waitFor(() => !isActorTransformed(hero), 'the end of the Form');
		await sized(heroToken, 1);
		expect(dataOf(heroToken)).toEqual(before);
	});

	test('removes the items and effects of the Form, and keeps an item that the hero got in it', async () => {
		await transform(hero, owl);
		const { part } = actorTransformOf(hero);
		await hero.createEmbeddedDocuments('Item', [
			{ name: `${TEST_PREFIX} Bite`, type: 'feature', ...part },
			{ name: `${TEST_PREFIX} Rope`, type: 'object' },
		]);
		await hero.createEmbeddedDocuments('ActiveEffect', [
			{ name: `${TEST_PREFIX} Pounce`, type: 'nimble', ...part },
		]);
		expect([...hero.effects].find(({ name }) => name.endsWith('Pounce'))?.active).toBe(true);

		await endActorTransformation(hero);

		await waitFor(() => names(hero.items).length === 1, 'the Bite to go');
		expect([names(hero.items), names(hero.effects)]).toEqual([[`${TEST_PREFIX} Rope`], []]);
	});

	test('a part of a Form that is gone does nothing, and the next start removes it', async () => {
		const gone = { flags: { [game.system.id]: { form: 'goneForm123456ab' } } };
		await hero.createEmbeddedDocuments('ActiveEffect', [
			{ name: `${TEST_PREFIX} Pounce`, type: 'nimble', ...gone },
		]);
		const pounce = [...hero.effects].find(({ name }) => name.endsWith('Pounce'))!;
		expect(pounce.active).toBe(false);

		await transform(hero, owl);

		await waitFor(
			() => !names(hero.effects).some((name) => name.endsWith('Pounce')),
			'the Pounce to go',
		);
		await endActorTransformation(hero);
	});
});

describe('the numbers of a transformation', () => {
	let hero: TestActor;
	let hawk: TestActor;
	let heroToken: Token;

	/** The numbers that the sheet, damage and Defend read. */
	function numbersOf(actor: TestActor) {
		const { attributes, savingThrows } = actor.system as {
			attributes: {
				armor: { value: number } | string;
				movement: Record<string, number>;
				damageResistances: string[];
				damageImmunities: string[];
				damageVulnerabilities: string[];
			};
			savingThrows: Record<string, { mod: number; defaultRollMode: number }>;
		};
		const tags = (actor as unknown as { tags: Set<string> }).tags;
		return {
			armor: [
				typeof attributes.armor === 'string' ? attributes.armor : attributes.armor.value,
				[...tags].filter((tag) => tag.startsWith('self:armor:')),
			],
			saves: Object.fromEntries(
				Object.entries(savingThrows).map(([key, { mod, defaultRollMode }]) => [
					key,
					[mod, defaultRollMode],
				]),
			),
			speeds: { ...attributes.movement },
			defenses: [
				[...attributes.damageResistances],
				[...attributes.damageImmunities],
				[...attributes.damageVulnerabilities],
			],
		};
	}

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		const scene = await createViewedTestScene(`${TEST_PREFIX} Numbers`);
		hero = await makeActor('Tessa', 'character', HERO_ART, {
			system: {
				abilities: { dexterity: { baseValue: 2 }, will: { baseValue: 3 } },
				savingThrows: { intelligence: { defaultRollMode: -1 } },
				attributes: { damageResistances: ['fire'] },
			},
		});
		hawk = await makeActor('Hawk', 'npc', OWL_ART, {
			system: {
				attributes: {
					sizeCategory: 'tiny',
					armor: 'medium',
					movement: { walk: 2, fly: 10 },
					damageImmunities: ['poison'],
					damageVulnerabilities: ['cold'],
				},
				savingThrows: {
					dexterity: { defaultRollMode: 1 },
					intelligence: { bonus: 1 },
					will: { defaultRollMode: -1 },
				},
			},
			prototypeToken: { texture: { src: OWL_ART }, width: 0.5, height: 0.5, depth: 0.5 },
		});
		heroToken = (await placeToken(scene, {
			name: `${TEST_PREFIX} Tessa`,
			actor: hero as never,
			gx: 5,
			gy: 5,
			disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL,
			actorLink: true,
		})) as Token;
		await heroToken.update({ texture: { src: HERO_ART } });
		hero.reset();
	});

	afterAll(async () => {
		await openWindow()?.close();
		await purgeTestDocuments(TEST_PREFIX);
	});

	test('keeps every number with Look only, and gives all data back at the end', async () => {
		const before = dataOf(heroToken);
		const own = numbersOf(hero);
		expect(own).toMatchObject({
			armor: [2, ['self:armor:none']],
			saves: { dexterity: [2, 0], intelligence: [0, -1], will: [3, 0] },
			speeds: { walk: 6, fly: 0 },
			defenses: [['fire'], [], []],
		});

		await transform(hero, hawk);

		expect(numbersOf(hero)).toEqual(own);

		await endActorTransformation(hero);
		await sized(heroToken, 1);
		expect(dataOf(heroToken)).toEqual(before);
	});

	test('uses the higher save and Speed of each kind with Use higher', async () => {
		await transform(hero, hawk, {
			boxes: [box('higherRow', 'saves'), box('higherRow', 'speeds')],
		});

		expect(numbersOf(hero)).toMatchObject({
			armor: [2, ['self:armor:none']],
			saves: {
				strength: [0, 0],
				dexterity: [2, 1],
				intelligence: [1, 0],
				will: [3, 0],
			},
			speeds: { walk: 6, fly: 10, swim: 0, climb: 0, burrow: 0 },
			defenses: [['fire'], [], []],
		});

		await endActorTransformation(hero);
	});

	test("uses the creature's numbers with neither box, and gives the hero its monster armor", async () => {
		const before = dataOf(heroToken);

		await transform(hero, hawk, {
			boxes: ['armor', 'saves', 'speeds', 'defenses'].map((row) => box('keepRow', row)),
		});

		expect(numbersOf(hero)).toEqual({
			armor: [0, ['self:armor:medium']],
			saves: {
				strength: [0, 0],
				dexterity: [0, 1],
				intelligence: [1, 0],
				will: [0, -1],
			},
			speeds: { walk: 2, fly: 10, swim: 0, climb: 0, burrow: 0 },
			defenses: [[], ['poison'], ['cold']],
		});

		await endActorTransformation(hero);
		await sized(heroToken, 1);
		expect(dataOf(heroToken)).toEqual(before);
	});

	test('keeps a Speed that the hero got during the form', async () => {
		await transform(hero, hawk, { boxes: [box('keepRow', 'speeds')] });

		await hero.update({ 'system.attributes.movement.walk': 8 });
		expect(numbersOf(hero).speeds).toMatchObject({ walk: 2, fly: 10 });

		await endActorTransformation(hero);
		expect(numbersOf(hero).speeds).toMatchObject({ walk: 8, fly: 0 });
		await hero.update({ 'system.attributes.movement.walk': 6 });
	});

	test.each(['npc', 'minion', 'soloMonster'])(
		"gives a monster of type %s the creature's numbers, then its own again",
		async (type) => {
			const monster = await makeActor(`Ogre ${type}`, type, BEAR_ART, {
				system: {
					attributes: { armor: 'heavy', movement: { walk: 6 } },
					savingThrows: { strength: { bonus: 3 } },
				},
			});
			const own = numbersOf(monster);
			expect(own).toMatchObject({
				armor: ['heavy', ['self:armor:heavy']],
				saves: { strength: [3, 0] },
			});

			await transform(monster, hawk, {
				boxes: ['armor', 'saves', 'speeds', 'defenses'].map((row) => box('keepRow', row)),
			});

			expect(numbersOf(monster)).toMatchObject({
				armor: ['medium', ['self:armor:medium']],
				saves: { strength: [0, 0], dexterity: [0, 1], intelligence: [1, 0], will: [0, -1] },
				speeds: { walk: 2, fly: 10 },
				defenses: [[], ['poison'], ['cold']],
			});

			await endActorTransformation(monster);
			expect(numbersOf(monster)).toEqual(own);
		},
	);
});

describe('the HP of a transformation', () => {
	let hero: TestActor;
	let worg: TestActor;

	interface Hp {
		value: number;
		max: number;
		temp: number;
	}

	/** The HP that the sheet shows, the Wounds, and the statuses Bloodied and Dying. */
	function healthOf(actor: TestActor) {
		const { hp, wounds } = (actor.system as { attributes: { hp: Hp; wounds: { value: number } } })
			.attributes;
		return {
			hp: [hp.value, hp.max, hp.temp],
			wounds: wounds.value,
			bloodied: actor.statuses.has('bloodied'),
			dying: actor.statuses.has('dying'),
		};
	}

	/** Waits for the GM's sync of Bloodied and Dying. */
	const synced = (actor: TestActor, state: { bloodied: boolean; dying: boolean }) =>
		waitFor(
			() =>
				actor.statuses.has('bloodied') === state.bloodied &&
				actor.statuses.has('dying') === state.dying,
			`Bloodied ${state.bloodied} and Dying ${state.dying}`,
		);

	const ownHp = () => box('keepRow', 'hp');
	const extraDamage = () =>
		game.i18n.format('NIMBLE.transformation.hp.extraDamage', { name: hero.name });
	const endAtZero = () => text('NIMBLE.transformation.hp.endAtZero');
	const keepAtEnd = (value: string) => text(`NIMBLE.transformation.atEnd.values.${value}`);

	/**
	 * Ends a Form that a test left, then gives the hero 30 of 40 HP, no temp HP and no Wounds. The GM's
	 * sync then sets Bloodied and Dying.
	 */
	async function heal(hp = 30, temp = 0) {
		const form = [...hero.effects].find(({ system }) => system.form);
		if (form) {
			await (form as unknown as { delete(): Promise<unknown> }).delete();
			await waitFor(() => !isActorTransformed(hero), 'the end of the last Form');
		}
		await waitFor(
			() =>
				!(hero.toObject().flags as Record<string, Record<string, unknown>>)?.[game.system.id]
					?.beforeForm,
			'the values from before the last Form',
		);
		await hero.update({
			'system.attributes.hp.value': hp,
			'system.attributes.hp.temp': temp,
			'system.attributes.wounds.value': 0,
		});
		await synced(hero, { bloodied: hp <= 20, dying: false });
	}

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		const scene = await createViewedTestScene(`${TEST_PREFIX} HP`);
		hero = await makeActor('Kira', 'character', HERO_ART, {
			system: { attributes: { hp: { value: 30, max: 40, temp: 0 } } },
		});
		worg = await makeActor('Worg', 'npc', WORG_ART, {
			system: { attributes: { hp: { value: 28, max: 28, temp: 0 } } },
		});
		await placeToken(scene, {
			name: `${TEST_PREFIX} Kira`,
			actor: hero as never,
			gx: 5,
			gy: 5,
			disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
			actorLink: true,
		});
	});

	afterAll(async () => {
		await openWindow()?.close();
		await purgeTestDocuments(TEST_PREFIX);
	});

	test("ends the Form at 0 HP, and deals only the damage above the Form's HP to the hero", async () => {
		await heal();
		await transform(hero, worg, { boxes: [ownHp()], switches: [extraDamage()] });
		expect(healthOf(hero).hp).toEqual([28, 28, 0]);

		await hero.applyDamage(35);
		await waitFor(() => !isActorTransformed(hero), 'the end at 0 HP');
		await waitFor(() => healthOf(hero).hp[0] === 23, 'the extra damage');

		expect(healthOf(hero)).toEqual({ hp: [23, 40, 0], wounds: 0, bloodied: false, dying: false });
	});

	test('gives the hero all of its own HP back when the extra damage is off', async () => {
		await heal();
		await transform(hero, worg, { boxes: [ownHp()] });

		await hero.applyDamage(35);
		await waitFor(() => !isActorTransformed(hero), 'the end at 0 HP');

		expect(healthOf(hero)).toEqual({ hp: [30, 40, 0], wounds: 0, bloodied: false, dying: false });
	});

	test('uses the temp HP first, and the extra damage does not use them again', async () => {
		await heal(30, 5);
		await transform(hero, worg, {
			boxes: [ownHp()],
			switches: [extraDamage()],
			atEnd: [keepAtEnd('tempHp')],
		});

		await hero.applyDamage(40);
		await waitFor(() => !isActorTransformed(hero), 'the end at 0 HP');
		await waitFor(() => healthOf(hero).hp[0] === 23, 'the extra damage');

		expect(healthOf(hero).hp).toEqual([23, 40, 5]);
	});

	test('the extra damage can start Dying, with the Wound of the drop', async () => {
		await heal(5);
		await transform(hero, worg, { boxes: [ownHp()], switches: [extraDamage()] });

		await hero.applyDamage(40);
		await waitFor(() => !isActorTransformed(hero), 'the end at 0 HP');
		await synced(hero, { bloodied: false, dying: true });

		expect(healthOf(hero)).toEqual({ hp: [0, 40, 0], wounds: 1, bloodied: false, dying: true });
	});

	test('follows the normal Dying rules in the Form when it does not end at 0 HP', async () => {
		await heal();
		await transform(hero, worg, { boxes: [ownHp()], switches: [endAtZero()] });

		await hero.applyDamage(28);
		await synced(hero, { bloodied: false, dying: true });

		expect(isActorTransformed(hero)).toBe(true);
		expect(healthOf(hero)).toEqual({ hp: [0, 28, 0], wounds: 1, bloodied: false, dying: true });

		await endActorTransformation(hero);
		await synced(hero, { bloodied: false, dying: false });

		expect(healthOf(hero)).toEqual({ hp: [30, 40, 0], wounds: 1, bloodied: false, dying: false });
	});

	test('Bloodied follows the HP at the start and at the end', async () => {
		await heal(15);
		expect(healthOf(hero).bloodied).toBe(true);

		await transform(hero, worg, { boxes: [ownHp()] });
		await synced(hero, { bloodied: false, dying: false });

		await hero.setCurrentHP(14);
		await synced(hero, { bloodied: true, dying: false });

		await endActorTransformation(hero);
		await synced(hero, { bloodied: true, dying: false });
		expect(healthOf(hero).hp).toEqual([15, 40, 0]);

		await heal(25);
		await transform(hero, worg, { boxes: [ownHp()] });
		await hero.setCurrentHP(10);
		await synced(hero, { bloodied: true, dying: false });

		await endActorTransformation(hero);
		await synced(hero, { bloodied: false, dying: false });
		expect(healthOf(hero).hp).toEqual([25, 40, 0]);
	});

	test("ends the Form when its HP is set to 0 by hand, and gives the hero's own HP back", async () => {
		await heal();
		await transform(hero, worg, { boxes: [ownHp()], switches: [extraDamage()] });

		await hero.setCurrentHP(0);
		await waitFor(() => !isActorTransformed(hero), 'the end at 0 HP');

		expect(healthOf(hero)).toEqual({ hp: [30, 40, 0], wounds: 0, bloodied: false, dying: false });
	});

	test("keeps 0 HP as the hero's own when it keeps its HP, also when a Lasts Until line ends the Form", async () => {
		const automation = getRuleAutomationEnabled();
		if (!automation) await setRuleAutomationEnabled(true);
		await heal();
		await transform(hero, worg);
		const form = [...hero.effects].find(({ system }) => system.form)!;
		await form.update({
			'system.lastsUntil': [{ kind: 'event', who: 'holder', event: 'zeroHp' }],
		});

		await hero.applyDamage(30);
		await waitFor(() => !isActorTransformed(hero), 'the end of the Lasts Until line');
		await synced(hero, { bloodied: false, dying: true });

		expect(healthOf(hero)).toEqual({ hp: [0, 40, 0], wounds: 1, bloodied: false, dying: true });
		if (!automation) await setRuleAutomationEnabled(false);
	});

	test('keeps healing and a rest of the hero when it keeps its HP, or gives the HP back', async () => {
		await heal();
		await transform(hero, worg);
		await hero.applyHealing(5);
		await endActorTransformation(hero);
		expect(healthOf(hero).hp).toEqual([35, 40, 0]);

		await heal();
		await transform(hero, worg, { atEnd: [keepAtEnd('hp')] });
		await hero.applyHealing(5);
		await endActorTransformation(hero);
		expect(healthOf(hero).hp).toEqual([30, 40, 0]);
	});

	test('keeps the Fury Dice by default, and gives back the Fury Dice from the start', async () => {
		await heal();
		const rage = await importPackItem(
			hero as unknown as Actor,
			'nimble-class-features',
			(entry) => entry.name === 'Rage',
		);
		const rules = (rage.toObject() as { system: { rules: Record<string, unknown>[] } }).system
			.rules;
		for (const rule of rules) if (rule.type === 'dicePool') rule.max = '4';
		await rage.update({ 'system.rules': rules } as Item.UpdateData);
		const path = `flags.${game.system.id}.dicePools.fury.faces`;
		const fury = () => foundry.utils.getProperty(rage, path);
		const roll = async (faces: number[]) => {
			await rage.update({ [path]: faces });
			await waitFor(() => JSON.stringify(fury()) === JSON.stringify(faces), `Fury Dice ${faces}`);
		};
		await roll([4, 2]);

		await transform(hero, worg);
		await roll([4]);
		await endActorTransformation(hero);
		expect(fury()).toEqual([4]);

		await transform(hero, worg, { atEnd: [keepAtEnd('pools')] });
		await roll([1]);
		await endActorTransformation(hero);
		await waitFor(() => JSON.stringify(fury()) === '[4]', 'the Fury Dice from the start');
		expect(fury()).toEqual([4]);
	});
});

describe('the HP of unlinked tokens', () => {
	let wolf: TestActor;
	let worg: TestActor;
	let scene: Scene;

	const ownHp = () => box('keepRow', 'hp');

	/** The HP that a token's actor shows. */
	const hpOf = (actor: TestActor) => {
		const { hp } = (actor.system as { attributes: { hp: { value: number; max: number } } })
			.attributes;
		return [hp.value, hp.max];
	};

	/** An unlinked token of the Wolf, with its own HP when `hp` is given. */
	async function wolfToken(name: string, gx: number, hp?: number) {
		const token = (await placeToken(scene, {
			name: `${TEST_PREFIX} ${name}`,
			actor: wolf as never,
			gx,
			gy: 5,
			disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
			actorLink: false,
		})) as Token;
		if (hp !== undefined) await actorOf(token).update({ 'system.attributes.hp.value': hp });
		return actorOf(token);
	}

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		scene = await createViewedTestScene(`${TEST_PREFIX} Tokens`);
		worg = await makeActor('Worg', 'npc', WORG_ART, {
			system: { attributes: { hp: { value: 28, max: 28, temp: 0 } } },
		});
	});

	beforeEach(async () => {
		for (const token of [...scene.tokens]) await token.delete();
		await wolf?.delete();
		wolf = await makeActor('Wolf', 'npc', BEAR_ART, {
			system: { attributes: { hp: { value: 10, max: 10, temp: 0 } } },
		});
	});

	afterAll(async () => {
		await openWindow()?.close();
		await purgeTestDocuments(TEST_PREFIX);
	});

	test("Bloodied follows the HP of a monster's Form at the start and at the end", async () => {
		const bloodied = () => wolf.statuses.has('bloodied');
		await wolf.update({ 'system.attributes.hp.value': 4 });
		await waitFor(bloodied, 'Bloodied on the Wolf');

		await transform(wolf, worg, { boxes: [ownHp()] });
		await waitFor(() => !bloodied(), 'no Bloodied in the Form');
		expect(hpOf(wolf)).toEqual([28, 28]);

		await endActorTransformation(wolf);
		await waitFor(bloodied, 'Bloodied at the end');
		expect(hpOf(wolf)).toEqual([4, 10]);
	});

	test('enters Last Stand in a Form only when the Form does not end at 0 HP', async () => {
		const lastStand = () => wolf.statuses.has('lastStand');
		await wolf.createEmbeddedDocuments('Item', [
			{
				name: `${TEST_PREFIX} Last Stand`,
				type: 'monsterFeature',
				system: { subtype: 'lastStand', lastStandHp: 6 },
			},
		] as never);

		await transform(wolf, worg, { boxes: [ownHp()] });
		await wolf.applyDamage(30);
		await waitFor(() => !isActorTransformed(wolf), 'the end at 0 HP');
		expect([hpOf(wolf), lastStand()]).toEqual([[10, 10], false]);

		await transform(wolf, worg, {
			boxes: [ownHp()],
			switches: [text('NIMBLE.transformation.hp.endAtZero')],
		});
		await wolf.applyDamage(30);
		await waitFor(lastStand, 'Last Stand in the Form');
		expect(hpOf(wolf)).toEqual([6, 28]);

		await endActorTransformation(wolf);
		expect([hpOf(wolf), lastStand()]).toEqual([[10, 10], true]);
	});

	test('gives a Form on a token the HP of the Form, and the token its own HP back', async () => {
		const hurt = await wolfToken('Hurt Wolf', 5, 5);

		await transform(hurt, worg, { boxes: [ownHp()] });
		expect([hpOf(hurt), hpOf(wolf)]).toEqual([
			[28, 28],
			[10, 10],
		]);

		await hurt.applyDamage(35);
		await waitFor(() => !isActorTransformed(hurt), 'the end at 0 HP');

		expect([hpOf(hurt), hpOf(wolf)]).toEqual([
			[5, 10],
			[10, 10],
		]);
	});

	test('gives each token of the base actor the HP of its Form, and then its own HP', async () => {
		const hurt = await wolfToken('Hurt Wolf', 5, 5);
		const fresh = await wolfToken('Fresh Wolf', 8);

		await transform(wolf, worg, { boxes: [ownHp()] });
		await waitFor(() => hpOf(hurt)[0] === 28, 'the HP of the Form on the hurt token');
		expect([hpOf(wolf), hpOf(hurt), hpOf(fresh)]).toEqual([
			[28, 28],
			[28, 28],
			[28, 28],
		]);

		await fresh.applyDamage(8);
		await endActorTransformation(wolf);
		await waitFor(() => hpOf(fresh)[0] === 10, 'the HP of the fresh token');

		expect([hpOf(wolf), hpOf(hurt), hpOf(fresh)]).toEqual([
			[10, 10],
			[5, 10],
			[10, 10],
		]);
	});

	test("keeps the HP of a token that ended its base actor's Form alone", async () => {
		const hurt = await wolfToken('Hurt Wolf', 5, 5);
		const fresh = await wolfToken('Fresh Wolf', 8);
		await transform(wolf, worg, { boxes: [ownHp()] });
		await waitFor(() => hpOf(hurt)[0] === 28, 'the HP of the Form on the hurt token');

		await hurt.applyDamage(30);
		await waitFor(() => !isActorTransformed(hurt), 'the end at 0 HP of the hurt token');
		expect([hpOf(hurt), isActorTransformed(wolf), hpOf(fresh)]).toEqual([[5, 10], true, [28, 28]]);

		await hurt.update({ 'system.attributes.hp.value': 4 });
		await endActorTransformation(wolf);
		await waitFor(() => hpOf(fresh)[0] === 10, 'the HP of the fresh token');

		expect([hpOf(wolf), hpOf(hurt), hpOf(fresh)]).toEqual([
			[10, 10],
			[4, 10],
			[10, 10],
		]);
	});
});

describe('Unusable features, spells and items', () => {
	const WAND = 'wand-charges';
	let hero: TestActor;
	let wolf: TestActor;

	/** The label of a group's box in the part "Features, spells and items". */
	const group = (key: string) => text(`NIMBLE.transformation.keep.groups.${key}`);

	function numbersOf(actor: TestActor) {
		const { attributes } = actor.system as {
			attributes: {
				armor: { value: number } | string;
				movement: { walk: number };
				initiative: { defaultRollMode: number };
			};
		};
		const tags = [...(actor as unknown as { tags: Set<string> }).tags];
		return {
			armor: typeof attributes.armor === 'string' ? attributes.armor : attributes.armor.value,
			armorTags: tags.filter((tag) => /^(self:)?armor:/.test(tag)).sort(),
			walk: attributes.movement.walk,
			initiative: attributes.initiative.defaultRollMode,
		};
	}

	function chargesOf(actor: TestActor) {
		const wand = [...actor.items].find(({ name }) => name === 'Proof Wand') as unknown as {
			flags: { nimble?: { chargePools?: Record<string, { current: number; max: number }> } };
		};
		const pool = wand.flags.nimble?.chargePools?.[WAND];
		return pool && [pool.current, pool.max];
	}

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		await createViewedTestScene(`${TEST_PREFIX} Unusable`);
		hero = await makeActor('Tessa', 'character', HERO_ART, {
			system: { abilities: { dexterity: { baseValue: 2 } } },
		});
		wolf = await makeActor('Wolf', 'npc', WORG_ART, {
			system: { attributes: { armor: 'medium', movement: { walk: 8 } } },
		});
		await importPackItem(
			hero as unknown as Actor,
			'nimble-ancestry-bonuses',
			(e) => e.name === 'Lithe',
		);
		await hero.createEmbeddedDocuments('Item', [
			{
				name: 'Proof Plate',
				type: 'object',
				system: {
					objectType: 'armor',
					equipped: true,
					rules: [
						{
							type: 'armorClass',
							id: 'plate',
							label: 'Proof Plate',
							mode: 'add',
							formula: '3',
							predicate: {},
							priority: 1,
							disabled: false,
						},
					],
				},
			},
			{
				name: 'Proof Wand',
				type: 'object',
				system: {
					objectType: 'weapon',
					equipped: true,
					rules: [
						{
							type: 'chargePool',
							id: 'wand',
							identifier: WAND,
							label: 'Wand charges',
							scope: 'item',
							max: '3',
							initial: 'max',
							predicate: {},
							priority: 1,
							recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '1' }],
						},
					],
				},
			},
		]);
		await waitFor(() => chargesOf(hero)?.[1] === 3, 'the pool of the wand');
		const wand = [...hero.items].find(({ name }) => name === 'Proof Wand') as unknown as Item;
		await wand.update({ [`flags.nimble.chargePools.${WAND}.current`]: 1 } as Item.UpdateData);
		await waitFor(() => chargesOf(hero)?.[0] === 1, 'a wand with 1 of 3 charges');
	});

	afterEach(async () => {
		await openWindow()?.close();
		if (isActorTransformed(hero)) await endActorTransformation(hero);
	});

	afterAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
	});

	test('keeps the +3 of Unusable armor while the Form keeps the armor, and gives all back at the end', async () => {
		const own = numbersOf(hero);
		expect(own).toEqual({ armor: 5, armorTags: ['armor:equipped'], walk: 7, initiative: 1 });

		await transform(hero, wolf, { switches: [group('armor')] });

		expect(numbersOf(hero)).toEqual(own);

		await endActorTransformation(hero);

		expect(numbersOf(hero)).toEqual(own);
	});

	test('does not count Unusable armor when the armor comes from the creature', async () => {
		await transform(hero, wolf, { boxes: [box('keepRow', 'armor')], switches: [group('armor')] });

		expect(numbersOf(hero)).toMatchObject({
			armor: 0,
			armorTags: ['armor:unarmored', 'self:armor:medium'],
		});

		await endActorTransformation(hero);

		expect(numbersOf(hero)).toMatchObject({ armor: 5, armorTags: ['armor:equipped'] });
	});

	test('turns off the advantage on Initiative of an Unusable Lithe, and keeps its Speed', async () => {
		await transform(hero, wolf, { switches: [group('ancestry')] });

		expect(numbersOf(hero)).toMatchObject({ walk: 7, initiative: 0 });

		await endActorTransformation(hero);

		expect(numbersOf(hero)).toMatchObject({ walk: 7, initiative: 1 });
	});

	test('keeps the missing charges of an Unusable item, and a rest in the Form restores them', async () => {
		expect(chargesOf(hero)).toEqual([1, 3]);

		await transform(hero, wolf, { switches: [group('weapons')] });
		expect(chargesOf(hero)).toEqual([1, 3]);

		await (hero as unknown as { triggerRest(o: object): Promise<unknown> }).triggerRest({
			restType: 'safe',
			skipChatCard: true,
		});
		await waitFor(() => chargesOf(hero)?.[0] === 3, 'the rest to restore the charges');

		await endActorTransformation(hero);
		expect(chargesOf(hero)).toEqual([3, 3]);
	});
});
