import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import ItemCardEffectsTestHarness from './ItemCardEffects.testHarness.svelte';

const saveNode = {
	id: 'save1',
	type: 'savingThrow',
	saveType: 'will',
	saveDC: 15,
	parentNode: null,
	parentContext: null,
	on: {},
};

describe('SavingThrowNode', () => {
	const g = globalThis as unknown as { canvas?: unknown; game: { user: unknown } };
	let saved: { canvas: unknown; user: unknown };

	beforeEach(() => {
		saved = { canvas: g.canvas, user: g.game.user };
		g.game.user = { id: 'gm', isGM: true };
		vi.stubGlobal('Roll', {
			replaceFormulaData: (formula: string) => formula,
			safeEval: (formula: string) => Number(formula),
		});
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) =>
				uuid === 'Actor.hulk.Item.pheromones'
					? { name: 'Confounding Pheromones.', system: {} }
					: null,
			),
		);
	});

	afterEach(() => {
		g.canvas = saved.canvas;
		g.game.user = saved.user;
		vi.unstubAllGlobals();
	});

	it('rolls the save with the tags of the item and the step that asked for it', async () => {
		const hero = { rollSavingThrowToChat: vi.fn() };
		g.canvas = { tokens: { controlled: [{ document: { actor: hero } }] } };
		const card = {
			id: 'card1',
			flags: { [SYSTEM_ID]: { itemUuid: 'Actor.hulk.Item.pheromones' } },
			effectNodes: [[saveNode]],
			system: { activation: { effects: [saveNode] } },
		};
		render(ItemCardEffectsTestHarness, {
			props: { messageDocument: card, effects: [saveNode] },
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Roll Save' }));

		expect(hero.rollSavingThrowToChat).toHaveBeenCalledWith('will', {
			dc: 15,
			rollTags: ['save:from', 'save:from:confounding-pheromones'],
			cardFlags: { askedBy: { cardId: 'card1', nodeId: 'save1' } },
		});
	});

	it('rolls the save of the caster that the card put in its targets with advantage, and the others as normal', async () => {
		const hero = { rollSavingThrowToChat: vi.fn() };
		const goblin = { rollSavingThrowToChat: vi.fn() };
		g.canvas = {
			tokens: {
				controlled: [
					{ document: { actor: hero, uuid: 'Scene.s.Token.hero' } },
					{ document: { actor: goblin, uuid: 'Scene.s.Token.goblin' } },
				],
			},
		};
		const card = {
			id: 'card1',
			flags: { [SYSTEM_ID]: { casterSave: { tokenUuid: 'Scene.s.Token.hero', rollMode: 1 } } },
			effectNodes: [[saveNode]],
			system: { activation: { effects: [saveNode] } },
		};
		render(ItemCardEffectsTestHarness, {
			props: { messageDocument: card, effects: [saveNode] },
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Roll Save' }));

		expect(hero.rollSavingThrowToChat).toHaveBeenCalledWith(
			'will',
			expect.objectContaining({ rollModeModifier: 1 }),
		);
		expect(goblin.rollSavingThrowToChat.mock.calls[0]?.[1]).not.toHaveProperty('rollModeModifier');
	});
});

describe('a save step that repeats', () => {
	const g = globalThis as unknown as { canvas?: unknown; game: Record<string, unknown> };
	const GOB = 'Scene.s.Token.gob';
	const OGRE = 'Scene.s.Token.ogre';
	let saved: Record<string, unknown>;
	let goblin: { isOwner: boolean; rollSavingThrowToChat: ReturnType<typeof vi.fn> };
	let ogre: { isOwner: boolean; rollSavingThrowToChat: ReturnType<typeof vi.fn> };

	const repeating = {
		...saveNode,
		rollMode: -1,
		repeat: true,
		stopText: "Can't Move Closer",
	};
	const totals: Record<string, number> = { s1: 17, s2: 9, s3: 11 };
	const run = (tokenUuid: string, outcomes: [string, string][], stopped = false) => ({
		tokenUuid,
		actorUuid: null,
		results: outcomes.map(([messageId, outcome]) => ({ messageId, outcome })),
		stopped,
	});

	function showCard(
		runs: Record<string, unknown>,
		{ user = { id: 'gm', isGM: true }, author = 'hero-player', ownsHero = false } = {},
	) {
		g.game.user = user;
		vi.stubGlobal('ChatMessage', {
			getSpeakerActor: () => ({ isOwner: ownsHero, getRollData: () => ({}) }),
		});
		const card = {
			id: 'card1',
			author: { id: author },
			isAuthor: user.id === author,
			flags: { [SYSTEM_ID]: { saveRuns: { save1: runs } } },
			effectNodes: [[repeating]],
			system: { targets: [GOB, OGRE], activation: { effects: [repeating] } },
			speaker: { actor: 'hero' },
			setFlag: vi.fn(async () => {}),
		};
		render(ItemCardEffectsTestHarness, {
			props: { messageDocument: card, effects: [repeating] },
		});
		return card;
	}

	beforeEach(() => {
		saved = { user: g.game.user, messages: g.game.messages };
		goblin = { isOwner: true, rollSavingThrowToChat: vi.fn() };
		ogre = { isOwner: true, rollSavingThrowToChat: vi.fn() };
		const tokens: Record<string, unknown> = {
			[GOB]: { uuid: GOB, name: 'Goblin', texture: { src: 'gob.webp' }, actor: goblin },
			[OGRE]: { uuid: OGRE, name: 'Ogre', texture: { src: 'ogre.webp' }, actor: ogre },
		};
		g.game.messages = {
			get: (id: string) => (id in totals ? { rolls: [{ total: totals[id] }] } : undefined),
		};
		vi.stubGlobal('Roll', {
			replaceFormulaData: (formula: string) => formula,
			safeEval: (f: string) => Number(f),
		});
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) => tokens[uuid] ?? null),
		);
	});

	afterEach(() => {
		g.game.user = saved.user;
		g.game.messages = saved.messages;
		vi.unstubAllGlobals();
	});

	it("shows each creature's own results, and asks only the creature that failed to save again", () => {
		showCard({
			gob: run(GOB, [['s1', 'pass']]),
			ogre: run(OGRE, [
				['s2', 'fail'],
				['s3', 'fail'],
			]),
		});

		const goblinRow = screen.getByRole('listitem', { name: 'Goblin' });
		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		expect(
			within(goblinRow)
				.getAllByRole('img')
				.map((chip) => chip.getAttribute('aria-label')),
		).toEqual(['Saved: 17']);
		expect(within(goblinRow).queryByRole('button')).toBeNull();
		expect(
			within(ogreRow)
				.getAllByRole('img')
				.map((chip) => chip.getAttribute('aria-label')),
		).toEqual(['Failed: 9', 'Failed: 11']);
		expect(within(ogreRow).getByRole('button', { name: 'Save again' })).toBeTruthy();
		expect(within(ogreRow).getByRole('button', { name: "Can't Move Closer" })).toBeTruthy();
	});

	it('asks a creature with no save yet for its first save', () => {
		showCard({});

		const goblinRow = screen.getByRole('listitem', { name: 'Goblin' });
		expect(within(goblinRow).getByRole('button', { name: 'Roll Save' })).toBeTruthy();
	});

	it("rolls the next save for that creature only, with the step's disadvantage", async () => {
		showCard({ ogre: run(OGRE, [['s2', 'fail']]) });

		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		await fireEvent.click(within(ogreRow).getByRole('button', { name: 'Save again' }));

		expect(goblin.rollSavingThrowToChat).not.toHaveBeenCalled();
		expect(ogre.rollSavingThrowToChat).toHaveBeenCalledWith('will', {
			dc: 15,
			rollModeModifier: -1,
			rollTags: ['save:from'],
			cardFlags: { askedBy: { cardId: 'card1', nodeId: 'save1', tokenUuid: OGRE } },
		});
	});

	it('shows no save button to a player who does not own the creature', () => {
		ogre.isOwner = false;
		showCard({ ogre: run(OGRE, [['s2', 'fail']]) }, { user: { id: 'other', isGM: false } });

		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		expect(within(ogreRow).queryByRole('button', { name: 'Save again' })).toBeNull();
	});

	it("stops that creature's repeats when the user clicks the stop button", async () => {
		const card = showCard(
			{ ogre: run(OGRE, [['s2', 'fail']]) },
			{ user: { id: 'hero-player', isGM: false } },
		);

		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		await fireEvent.click(within(ogreRow).getByRole('button', { name: "Can't Move Closer" }));

		expect(card.setFlag).toHaveBeenCalledWith(SYSTEM_ID, 'saveRuns.save1.ogre.stopped', true);
	});

	it('lets a player who owns the hero of the card use the stop button', () => {
		showCard(
			{ ogre: run(OGRE, [['s2', 'fail']]) },
			{ user: { id: 'co-owner', isGM: false }, ownsHero: true },
		);

		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		const stop = within(ogreRow).getByRole('button', {
			name: "Can't Move Closer",
		}) as HTMLButtonElement;
		expect(stop.disabled).toBe(false);
	});

	it('does not let another player use the stop button', () => {
		showCard({ ogre: run(OGRE, [['s2', 'fail']]) }, { user: { id: 'other', isGM: false } });

		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		const stop = within(ogreRow).getByRole('button', {
			name: "Can't Move Closer",
		}) as HTMLButtonElement;
		expect(stop.disabled).toBe(true);
	});

	it('asks for no more saves once a run is stopped, and says so', () => {
		showCard({ ogre: run(OGRE, [['s2', 'fail']], true) });

		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		expect(within(ogreRow).queryByRole('button')).toBeNull();
		expect(within(ogreRow).getByText("Stopped: Can't Move Closer")).toBeTruthy();
	});

	it('asks for no more saves once a failed result has changed to a success', () => {
		showCard({
			ogre: run(OGRE, [
				['s2', 'pass'],
				['s3', 'fail'],
			]),
		});

		const ogreRow = screen.getByRole('listitem', { name: 'Ogre' });
		expect(within(ogreRow).queryByRole('button')).toBeNull();
	});
});
