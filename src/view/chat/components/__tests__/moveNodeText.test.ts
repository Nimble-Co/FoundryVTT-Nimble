import { movementChipsFor, moveNodeText } from '../moveNodeText.ts';

const baseGame = game;

/** Fills every placeholder, as Foundry does; the shared mock fills only the first of a repeated one. */
function formatAll(key: string, data?: Record<string, string>): string {
	const text = baseGame.i18n.localize(key);
	return data ? text.replace(/{[^}]+}/g, (slot) => data[slot.slice(1, -1)]) : text;
}

beforeEach(() => {
	vi.stubGlobal('game', { ...baseGame, i18n: { ...baseGame.i18n, format: formatAll } });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const SPEAKER_TOKEN = 'Scene.s1.Token.hero';
const TRACKING = { tracking: true };

function moveNode(overrides: Record<string, unknown> = {}) {
	return {
		id: 'push1',
		type: 'move',
		kind: 'forced',
		recipient: 'targets',
		distance: '2',
		distanceBySize: {},
		ignoreDifficultTerrain: true,
		direction: 'away',
		parentContext: null,
		parentNode: null,
		...overrides,
	} as never;
}

function offer(overrides: Record<string, unknown> = {}) {
	return {
		id: 'push1.tok1',
		nodeId: 'push1',
		tokenUuid: 'Scene.s1.Token.tok1',
		name: 'Goblin Cutthroat',
		kind: 'forced',
		spaces: 2,
		ignoreDifficultTerrain: true,
		state: 'open',
		usedBy: null,
		movedSpaces: null,
		stopped: false,
		conditional: false,
		...overrides,
	} as never;
}

function card(movementOffers: unknown[], effects: unknown[] = []) {
	return {
		speaker: { scene: 's1', token: 'hero', actor: 'a1' },
		system: { actorName: 'Sir Brannon', movementOffers, activation: { effects } },
	};
}

function summaryOf(node: never, offers: unknown[]) {
	return moveNodeText(card(offers, [node]), node, TRACKING).summary;
}

function chipOf(node: never, entry: never, options = TRACKING) {
	return moveNodeText(card([entry], [node]), node, options).chip(entry);
}

describe('moveNodeText', () => {
	describe('summary line', () => {
		it.each([
			['away', 'Pushed 2 spaces away from Sir Brannon.'],
			['toward', 'Pulled 2 spaces toward Sir Brannon.'],
			['any', 'Moved 2 spaces in any direction.'],
		])('names a %s push with the book verb', (direction, expected) => {
			expect(summaryOf(moveNode({ direction }), [offer()])).toBe(expected);
		});

		it('points to each creature when the distances differ', () => {
			const offers = [
				offer(),
				offer({ id: 'push1.tok2', tokenUuid: 'Scene.s1.Token.tok2', spaces: 3 }),
			];
			expect(summaryOf(moveNode(), offers)).toBe(
				'Pushed away from Sir Brannon. Each creature shows its spaces.',
			);
		});

		it('drops the distance when no creature gets the move', () => {
			expect(summaryOf(moveNode(), [])).toBe('Pushed away from Sir Brannon.');
			expect(summaryOf(moveNode(), [offer({ spaces: 0 })])).toBe('Pushed away from Sir Brannon.');
		});

		it('says a move for free is for free, with the terrain clause only when it ignores difficult terrain', () => {
			const self = { kind: 'free', recipient: 'self', direction: 'any' };
			const selfOffer = { tokenUuid: SPEAKER_TOKEN, kind: 'free', spaces: 6 };
			expect(summaryOf(moveNode(self), [offer(selfOffer)])).toBe(
				'Can move up to 6 spaces for free, ignoring difficult terrain.',
			);
			expect(
				summaryOf(moveNode({ ...self, ignoreDifficultTerrain: false }), [offer(selfOffer)]),
			).toBe('Can move up to 6 spaces for free.');
		});

		it('gives a move for free its direction', () => {
			const node = moveNode({ kind: 'free', direction: 'toward', ignoreDifficultTerrain: false });
			expect(summaryOf(node, [offer({ kind: 'free', spaces: 3 })])).toBe(
				'Can move up to 3 spaces toward Sir Brannon for free.',
			);
			const offers = [
				offer({ kind: 'free', spaces: 3 }),
				offer({ id: 'push1.tok2', tokenUuid: 'Scene.s1.Token.tok2', kind: 'free', spaces: 4 }),
			];
			expect(summaryOf(node, offers)).toBe(
				'Can move toward Sir Brannon for free. Each creature shows its spaces.',
			);
		});

		it('names the creature that gives the move, not the actor of the card that hosts it', () => {
			const node = moveNode({ kind: 'free', direction: 'toward', sourceName: 'Kara' });
			expect(summaryOf(node, [offer({ kind: 'free', spaces: 3 })])).toContain('toward Kara');
		});

		it('hides the direction when the feature user is the only creature that moves', () => {
			expect(
				summaryOf(moveNode({ recipient: 'self' }), [offer({ tokenUuid: SPEAKER_TOKEN })]),
			).toBe('Moved 2 spaces.');
			expect(summaryOf(moveNode(), [offer({ tokenUuid: SPEAKER_TOKEN })])).toBe('Moved 2 spaces.');
		});

		it('says "up to" only for a move for free, unless the node sets it', () => {
			const pull = moveNode({ direction: 'toward', upTo: true });
			expect(summaryOf(pull, [offer()])).toBe('Pulled up to 2 spaces toward Sir Brannon.');
			expect(chipOf(pull, offer()).tooltip).toBe(
				'Waiting to be pulled up to 2 spaces toward Sir Brannon.',
			);
			expect(chipOf(pull, offer({ conditional: true })).tooltip).toBe(
				'Will be pulled up to 2 spaces toward Sir Brannon, depending on the save.',
			);

			const exact = moveNode({ kind: 'free', ignoreDifficultTerrain: false, upTo: false });
			const entry = offer({ kind: 'free', spaces: 3 });
			expect(summaryOf(exact, [entry])).toBe('Can move 3 spaces away from Sir Brannon for free.');
			expect(chipOf(exact, offer({ kind: 'free', spaces: 3, conditional: true })).tooltip).toBe(
				'Can move 3 spaces away from Sir Brannon for free, depending on the save.',
			);
		});

		it('leaves no gap when there is no distance and no direction', () => {
			const self = moveNode({ kind: 'free', recipient: 'self', ignoreDifficultTerrain: false });
			expect(summaryOf(self, [])).toBe('Can move for free.');
			expect(summaryOf(moveNode({ recipient: 'self' }), [])).toBe('Moved.');
		});

		it('never mentions terrain for a push', () => {
			expect(summaryOf(moveNode(), [offer()])).not.toMatch(/terrain/);
		});
	});

	describe('chip', () => {
		it.each([
			['open', {}, '2', 'Waiting to be pushed 2 spaces away from Sir Brannon.'],
			['taken', { state: 'taken', movedSpaces: 2 }, '2/2', 'Pushed the full 2 spaces.'],
			['unused', { state: 'unused' }, 'Not pushed', 'Not pushed. The token was moved another way.'],
			['lapsed', { state: 'lapsed' }, 'Not pushed', 'Not pushed. The turn ended first.'],
		])('tells a %s push in plain words', (status, overrides, label, tooltip) => {
			const chip = chipOf(moveNode(), offer(overrides));
			expect(chip).toMatchObject({ status, label, tooltip });
		});

		it('adds the obstacle reminder to a push that fell short', () => {
			const chip = chipOf(moveNode(), offer({ state: 'taken', spaces: 3, movedSpaces: 1 }));
			expect(chip.status).toBe('short');
			expect(chip.label).toBe('1/3');
			expect(chip.tooltip).toBe(
				'Pushed 1 of 3 spaces. If an obstacle stopped Goblin Cutthroat, Goblin Cutthroat takes 2d6 bludgeoning damage. If Goblin Cutthroat hit another creature, the two creatures split this damage.',
			);
		});

		it.each([
			['toward', 'Waiting to be pulled 2 spaces toward Sir Brannon.', 'Not pulled'],
			['any', 'Waiting to be moved 2 spaces in any direction.', 'Not moved'],
		])('uses the %s verb', (direction, openTooltip, notMovedLabel) => {
			const node = moveNode({ direction });
			expect(chipOf(node, offer()).tooltip).toBe(openTooltip);
			expect(chipOf(node, offer({ state: 'lapsed' })).label).toBe(notMovedLabel);
		});

		it('never says "Not moved" of a creature that moved another way', () => {
			const expected = {
				status: 'unused',
				label: 'Not used',
				tooltip: 'Not moved by this effect. The token was moved another way.',
			};
			const unused = offer({ state: 'unused' });
			expect(chipOf(moveNode({ direction: 'any' }), unused)).toMatchObject(expected);
			const self = offer({ state: 'unused', tokenUuid: SPEAKER_TOKEN });
			expect(chipOf(moveNode({ recipient: 'self' }), self)).toMatchObject(expected);
		});

		it.each([
			['open', {}, '3', 'Can move up to 3 spaces toward Sir Brannon for free.'],
			['taken', { state: 'taken', movedSpaces: 3 }, '3/3', 'Moved the full 3 spaces for free.'],
			['partial', { state: 'taken', movedSpaces: 2 }, '2/3', 'Moved 2 of 3 spaces for free.'],
			[
				'short',
				{ state: 'taken', movedSpaces: 2, stopped: true },
				'2/3',
				'Moved 2 of 3 spaces for free before something blocked the path.',
			],
			[
				'unused',
				{ state: 'unused' },
				'Not used',
				'Did not move for free. The token was moved another way.',
			],
			['lapsed', { state: 'lapsed' }, 'Not used', 'Did not move for free. The turn ended first.'],
		])('tells a %s move for free in plain words', (status, overrides, label, tooltip) => {
			const node = moveNode({ kind: 'free', direction: 'toward', ignoreDifficultTerrain: false });
			const chip = chipOf(node, offer({ kind: 'free', spaces: 3, ...overrides }));
			expect(chip).toMatchObject({ status, label, tooltip });
		});

		it('uses the singular for one space', () => {
			expect(chipOf(moveNode(), offer({ spaces: 1 })).tooltip).toBe(
				'Waiting to be pushed 1 space away from Sir Brannon.',
			);
			expect(chipOf(moveNode(), offer({ spaces: 1, state: 'taken', movedSpaces: 1 })).tooltip).toBe(
				'Pushed the full 1 space.',
			);
		});

		it('states an open push instead of waiting for it when nothing records the drag', () => {
			expect(chipOf(moveNode(), offer(), { tracking: false })).toMatchObject({
				status: 'untracked',
				label: '2',
				tooltip: 'Pushed 2 spaces away from Sir Brannon.',
			});
		});

		it('states a move that a toggle change untracked, with tracking back on', () => {
			expect(chipOf(moveNode(), offer({ state: 'untracked' }))).toMatchObject({
				status: 'untracked',
				label: '2',
				tooltip: 'Pushed 2 spaces away from Sir Brannon.',
			});
			const free = moveNode({ kind: 'free', direction: 'toward', ignoreDifficultTerrain: false });
			expect(chipOf(free, offer({ kind: 'free', spaces: 3, state: 'untracked' })).tooltip).toBe(
				'Can move up to 3 spaces toward Sir Brannon for free.',
			);
		});

		it('never shows a code word', () => {
			const states = [
				{},
				{ state: 'taken', movedSpaces: 2 },
				{ state: 'taken', movedSpaces: 1 },
				{ state: 'unused' },
				{ state: 'lapsed' },
				{ state: 'untracked' },
				{ conditional: true },
			];
			for (const kind of ['forced', 'free']) {
				for (const overrides of states) {
					const chip = chipOf(moveNode({ kind }), offer({ kind, ...overrides }));
					expect(`${chip.label} ${chip.tooltip}`).not.toMatch(/offer|taken|unused|lapse|untrack/i);
				}
			}
		});
	});

	describe('a move a save decides', () => {
		function saveCard(context: string, entry: never) {
			const push = moveNode();
			const effects = [
				{
					id: 'save1',
					type: 'savingThrow',
					parentContext: null,
					parentNode: null,
					on: { [context]: [push] },
				},
			];
			return { push, text: moveNodeText(card([entry], effects), push, TRACKING) };
		}

		it.each([
			['failedSave', 'Will be pushed 2 spaces away from Sir Brannon on a failed save.'],
			['passedSave', 'Will be pushed 2 spaces away from Sir Brannon on a passed save.'],
			['failedSaveBy5', 'Will be pushed 2 spaces away from Sir Brannon, depending on the save.'],
		])('names the %s outcome', (context, tooltip) => {
			const entry = offer({ conditional: true });
			const { text } = saveCard(context, entry);
			expect(text.chip(entry)).toMatchObject({ status: 'conditional', label: '2', tooltip });
		});

		it('finds the save outcome above a nested node', () => {
			const push = moveNode();
			const entry = offer({ conditional: true });
			const effects = [
				{
					id: 'save1',
					type: 'savingThrow',
					parentContext: null,
					parentNode: null,
					on: {
						failedSave: [
							{
								id: 'damage1',
								type: 'damage',
								parentContext: null,
								parentNode: null,
								on: { hit: [push] },
							},
						],
					},
				},
			];
			expect(moveNodeText(card([entry], effects), push, TRACKING).chip(entry).tooltip).toBe(
				'Will be pushed 2 spaces away from Sir Brannon on a failed save.',
			);
		});
	});

	describe('obstacle reminder', () => {
		const text = (entry: never, node = moveNode()) =>
			moveNodeText(card([entry], [node]), node, TRACKING).obstacleDamage(entry);

		it('is there only for a push that fell short', () => {
			expect(text(offer({ state: 'taken', spaces: 3, movedSpaces: 1 }))).toMatch(
				/^If an obstacle stopped Goblin Cutthroat, Goblin Cutthroat takes 2d6 bludgeoning damage\./,
			);
			expect(text(offer({ state: 'taken', movedSpaces: 2 }))).toBeNull();
			expect(text(offer())).toBeNull();
			expect(
				text(
					offer({ kind: 'free', state: 'taken', spaces: 3, movedSpaces: 1, stopped: true }),
					moveNode({ kind: 'free' }),
				),
			).toBeNull();
		});
	});

	it('lists only the offers of its own node that have a distance', () => {
		const node = moveNode();
		const offers = [
			offer(),
			offer({ id: 'push1.tok2', tokenUuid: 'Scene.s1.Token.tok2', spaces: 0 }),
			offer({ id: 'push2.tok1', nodeId: 'push2' }),
		];
		expect(moveNodeText(card(offers, [node]), node, TRACKING).offers).toHaveLength(1);
	});
});

describe('a conditional offer', () => {
	it.each([
		['open', {}],
		['taken', { state: 'taken', movedSpaces: 1 }],
		['unused', { state: 'unused' }],
		['lapsed', { state: 'lapsed' }],
		['untracked', { state: 'untracked' }],
	])('reads as conditional when %s', (_state, overrides) => {
		const chip = chipOf(moveNode(), offer({ conditional: true, ...overrides }));
		expect(chip).toMatchObject({ status: 'conditional', label: '2' });
	});
});

describe('movementChipsFor', () => {
	it('gives one creature a chip for each move node that moves it, in tree order', () => {
		const push = moveNode();
		const pull = moveNode({ id: 'pull1', direction: 'toward' });
		const effects = [
			push,
			{
				id: 'save1',
				type: 'savingThrow',
				parentContext: null,
				parentNode: null,
				on: { failedSave: [pull] },
			},
		];
		const offers = [
			offer({ id: 'pull1.tok1', nodeId: 'pull1', conditional: true }),
			offer({ id: 'push1.tok2', tokenUuid: 'Scene.s1.Token.tok2' }),
			offer(),
		];
		const chips = movementChipsFor(card(offers, effects), 'Scene.s1.Token.tok1', TRACKING);
		expect(chips.map((chip) => chip.key)).toEqual(['push1.tok1', 'pull1.tok1']);
		expect(chips[1].tooltip).toBe('Will be pulled 2 spaces toward Sir Brannon on a failed save.');
	});

	it('gives no chip for an offer of zero spaces', () => {
		const push = moveNode();
		expect(
			movementChipsFor(card([offer({ spaces: 0 })], [push]), 'Scene.s1.Token.tok1', TRACKING),
		).toEqual([]);
	});
});

describe('a teleport on the card', () => {
	const teleportNode = (overrides: Record<string, unknown> = {}) =>
		moveNode({
			id: 'tp1',
			kind: 'teleport',
			recipient: 'self',
			distance: '12',
			direction: 'any',
			...overrides,
		});
	const teleportOffer = (overrides: Record<string, unknown> = {}) =>
		offer({
			id: 'tp1.hero',
			nodeId: 'tp1',
			tokenUuid: SPEAKER_TOKEN,
			name: 'Tessa',
			kind: 'teleport',
			spaces: 12,
			sightOnly: false,
			...overrides,
		});

	it('says the creature can teleport up to the range', () => {
		expect(summaryOf(teleportNode(), [teleportOffer()])).toBe('Can teleport up to 12 spaces.');
	});

	it('names the kind Teleport', () => {
		const text = moveNodeText(card([teleportOffer()], [teleportNode()]), teleportNode(), TRACKING);
		expect(text.kindLabel).toBe('Teleport');
	});

	it('adds the text on the card after the distance', () => {
		const node = teleportNode({ cardText: 'in a straight line' });
		expect(summaryOf(node, [teleportOffer()])).toBe(
			'Can teleport up to 12 spaces in a straight line.',
		);
	});

	it('shows the range on the chip while the teleport waits', () => {
		const chip = chipOf(teleportNode(), teleportOffer());
		expect(chip).toMatchObject({ status: 'open', label: '12' });
		expect(chip.tooltip).toBe('Can teleport up to 12 spaces.');
	});

	it('says how far the creature teleported', () => {
		const chip = chipOf(teleportNode(), teleportOffer({ state: 'taken', movedSpaces: 5 }));
		expect(chip).toMatchObject({ status: 'partial', label: '5/12' });
		expect(chip.tooltip).toBe('Teleported 5 of 12 spaces.');
	});

	it('says how far a teleport past the range went', () => {
		const chip = chipOf(teleportNode(), teleportOffer({ state: 'taken', movedSpaces: 14 }));
		expect(chip).toMatchObject({ status: 'over', label: '14/12' });
		expect(chip.tooltip).toBe('Teleported 14 spaces, past the range of 12 spaces.');
	});

	it('says the creature did not teleport after a normal move', () => {
		const chip = chipOf(teleportNode(), teleportOffer({ state: 'unused' }));
		expect(chip).toMatchObject({ status: 'unused', label: 'Not used' });
		expect(chip.tooltip).toBe('Did not teleport. The token was moved another way.');
	});

	it('says the turn ended first', () => {
		const chip = chipOf(teleportNode(), teleportOffer({ state: 'lapsed' }));
		expect(chip.tooltip).toBe('Did not teleport. The turn ended first.');
	});

	it('states the teleport while tracking is off', () => {
		const chip = chipOf(teleportNode(), teleportOffer(), { tracking: false });
		expect(chip).toMatchObject({ status: 'untracked' });
		expect(chip.tooltip).toBe('Can teleport up to 12 spaces.');
	});

	it('adds no damage line to a teleport past its range', () => {
		const node = teleportNode();
		const taken = teleportOffer({ state: 'taken', movedSpaces: 14 });
		expect(moveNodeText(card([taken], [node]), node, TRACKING).obstacleDamage(taken)).toBeNull();
	});
});

describe('the text on the card for the other kinds', () => {
	it('goes after the distance of a move for free', () => {
		const node = moveNode({
			id: 'f1',
			kind: 'free',
			recipient: 'self',
			distance: '6',
			direction: 'any',
			ignoreDifficultTerrain: false,
			cardText: 'in a straight line',
		});
		const entry = offer({
			id: 'f1.hero',
			nodeId: 'f1',
			tokenUuid: SPEAKER_TOKEN,
			kind: 'free',
			spaces: 6,
		});
		expect(summaryOf(node, [entry])).toBe('Can move up to 6 spaces in a straight line for free.');
	});

	it('goes after the direction of a push', () => {
		const node = moveNode({ cardText: 'in a straight line' });
		expect(summaryOf(node, [offer()])).toBe(
			'Pushed 2 spaces away from Sir Brannon in a straight line.',
		);
	});

	it('is left out when the step has none, as on an old step', () => {
		expect(summaryOf(moveNode(), [offer()])).toBe('Pushed 2 spaces away from Sir Brannon.');
	});
});
