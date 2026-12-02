/**
 * Transformations by hand on live Foundry V14.
 *
 * The drop on a sheet, the Transform window and End transformation are DOM events on the controls
 * that a player uses. The API only makes documents, changes the data of a token and reads results.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	attackFeatureData,
	clearTargets,
	createViewedTestScene,
	messageFromFlow,
	messageNode,
	placeToken,
	purgeTestDocuments,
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

const isTransformed = (actor: TestActor) => [...actor.effects].some(({ system }) => system.form);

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

/**
 * Drops the creature on the sheet of the actor, then clicks Transform. Under Advanced, it first
 * clicks the name of the Form and each box in the Numbers part.
 */
async function transform(
	actor: TestActor,
	creature: TestActor,
	{ name, boxes = [] }: { name?: string; boxes?: string[] } = {},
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
	if (name || boxes.length) click(window, text('NIMBLE.transformation.advanced'));
	if (name) {
		await waitFor(() => window.textContent!.includes(name), `the name ${name}`);
		click(window, name);
	}
	for (const label of boxes) {
		await waitFor(() => !!window.querySelector(`input[aria-label="${label}"]`), label);
		window.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!.click();
	}
	click(window, text('NIMBLE.transformation.transform'));
	await waitFor(() => isTransformed(actor), 'the Form');
	await stillTokens();
}

/** Clicks End transformation on the sheet. */
async function endTransformation(actor: TestActor) {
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

		await endTransformation(hero);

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

		await endTransformation(actor);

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

		await endTransformation(actorOf(worgToken));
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

		await endTransformation(hero);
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

		await endTransformation(hero);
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

		await endTransformation(hero);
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

		await endTransformation(actorOf(worgToken));
		await sized(worgToken, 0.5);
		expect(worgToken.overrides).toMatchObject({ texture: { src: OWL_ART } });

		await endTransformation(worg);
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

		await endTransformation(hero);
		await sized(made, 1);
		expect(placeOf(made)).toEqual({ x: 300, y: 300, width: 1, height: 1 });
		await made.delete();
	});

	/** The effect of the Form, and the data that makes an item or an effect a part of it. */
	function formOf(actor: TestActor) {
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
		await formOf(hero).effect.update(timed);

		await formOf(hero).effect.update(changes);

		await waitFor(() => !isTransformed(hero), 'the effect to go');
		await sized(heroToken, 1);
		expect(dataOf(heroToken)).toEqual(before);
	});

	test('ends the Form when the item that gave it is deleted, as for other effects', async () => {
		const before = dataOf(heroToken);
		const [charm] = (await hero.createEmbeddedDocuments('Item', [
			{ name: `${TEST_PREFIX} Charm`, type: 'object' },
		])) as unknown as { uuid: string; delete(): Promise<unknown> }[];
		await transform(hero, owl);
		await formOf(hero).effect.update({ origin: charm.uuid });

		await charm.delete();

		await waitFor(() => !isTransformed(hero), 'the end of the Form');
		await sized(heroToken, 1);
		expect(dataOf(heroToken)).toEqual(before);
	});

	test('removes the items and effects of the Form, and keeps an item that the hero got in it', async () => {
		await transform(hero, owl);
		const { part } = formOf(hero);
		await hero.createEmbeddedDocuments('Item', [
			{ name: `${TEST_PREFIX} Bite`, type: 'feature', ...part },
			{ name: `${TEST_PREFIX} Rope`, type: 'object' },
		]);
		await hero.createEmbeddedDocuments('ActiveEffect', [
			{ name: `${TEST_PREFIX} Pounce`, type: 'nimble', ...part },
		]);
		expect([...hero.effects].find(({ name }) => name.endsWith('Pounce'))?.active).toBe(true);

		await endTransformation(hero);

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
		await endTransformation(hero);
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

		await endTransformation(hero);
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

		await endTransformation(hero);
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

		await endTransformation(hero);
		await sized(heroToken, 1);
		expect(dataOf(heroToken)).toEqual(before);
	});

	test('keeps a Speed that the hero got during the form', async () => {
		await transform(hero, hawk, { boxes: [box('keepRow', 'speeds')] });

		await hero.update({ 'system.attributes.movement.walk': 8 });
		expect(numbersOf(hero).speeds).toMatchObject({ walk: 2, fly: 10 });

		await endTransformation(hero);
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

			await endTransformation(monster);
			expect(numbersOf(monster)).toEqual(own);
		},
	);
});
