import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { createSubscriber } from 'svelte/reactivity';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { CardEvent } from '#types/cardEvent.d.ts';
import { openDoneLines } from '../../../../../tests/fixtures/openDoneLines.js';
// @ts-expect-error - Svelte component default export is provided by the Svelte compiler
import CardEvents from '../CardEvents.svelte';

const { undoEndedEffect } = vi.hoisted(() => ({
	undoEndedEffect: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('#utils/lastsUntil/endEffects.js', () => ({ undoEndedEffect }));

const { rollRequestedSave } = vi.hoisted(() => ({
	rollRequestedSave: vi.fn(async (..._args: unknown[]) => true),
}));

const { chooseTempHp } = vi.hoisted(() => ({
	chooseTempHp: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('#utils/actor/tempHpChoice.js', () => ({
	chooseTempHp,
	canChooseTempHp: (action: { holderUuid: string }) =>
		!!(globalThis as Globals).game.user?.isGM ||
		!!(globalThis as Globals).fromUuidSync(action.holderUuid)?.isOwner,
}));

vi.mock('#utils/saveRequest/saveRequests.js', () => ({
	rollRequestedSave,
	canRollRequest: (action: { holderUuid: string; saveMessageId?: string }) =>
		!action.saveMessageId &&
		(!!(globalThis as Globals).game.user?.isGM ||
			!!(globalThis as Globals).fromUuidSync(action.holderUuid)?.isOwner),
}));

const { takeTurnDamage, undoTurnDamage } = vi.hoisted(() => ({
	takeTurnDamage: vi.fn(async (..._args: unknown[]) => true),
	undoTurnDamage: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('#utils/damage/turnDamageLine.js', () => ({
	takeTurnDamage,
	undoTurnDamage,
	canActOnTurnDamage: (action: { holderUuid: string }) =>
		!!(globalThis as Globals).game.user?.isGM ||
		!!(globalThis as Globals).fromUuidSync(action.holderUuid)?.isOwner,
}));

const { actOnStackGain } = vi.hoisted(() => ({
	actOnStackGain: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('#utils/actor/stackGainLine.js', () => ({
	actOnStackGain,
	canActOnStackGain: (action: { holderUuid: string }) =>
		!!(globalThis as Globals).game.user?.isGM ||
		!!(globalThis as Globals).fromUuidSync(action.holderUuid)?.isOwner,
}));

const { actOnZeroHp } = vi.hoisted(() => ({
	actOnZeroHp: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('#utils/lastsUntil/zeroHpAtEnd.js', () => ({
	actOnZeroHp,
	canActOnZeroHp: (action: { holderUuid: string }) =>
		!!(globalThis as Globals).game.user?.isGM ||
		!!(globalThis as Globals).fromUuidSync(action.holderUuid)?.isOwner,
}));

const { endEscape } = vi.hoisted(() => ({
	endEscape: vi.fn(async (..._args: unknown[]) => true),
}));

vi.mock('#utils/lastsUntil/escapeFollow.js', () => ({
	endEscape,
	canRuleEscape: (action: { holderUuid: string }) =>
		!!(globalThis as Globals).game.user?.isGM ||
		!!(globalThis as Globals).fromUuidSync(action.holderUuid)?.isOwner,
}));

const { endWaiting, emptyPoolFromLine, settleCritDiceLine } = vi.hoisted(() => ({
	endWaiting: vi.fn(async (..._args: unknown[]) => true),
	emptyPoolFromLine: vi.fn(async (..._args: unknown[]) => true),
	settleCritDiceLine: vi.fn(async (..._args: unknown[]) => true),
}));

const ownerOrGm = (uuid: string) =>
	!!(globalThis as Globals).game.user?.isGM ||
	!!(globalThis as Globals).fromUuidSync(uuid)?.isOwner;

vi.mock('#utils/lastsUntil/endWaiting.js', () => ({
	endWaiting,
	canEndWaiting: (action: { holderUuid: string }) => ownerOrGm(action.holderUuid),
}));

vi.mock('#utils/dicePool/emptyPoolLine.js', () => ({
	emptyPoolFromLine,
	canEmptyPool: (action: { holderUuid: string }) => ownerOrGm(action.holderUuid),
}));

const { freeUseFromLine, freeUseBlockedReason } = vi.hoisted(() => ({
	freeUseFromLine: vi.fn(async (..._args: unknown[]) => true),
	freeUseBlockedReason: vi.fn((..._args: unknown[]): string | null => null),
}));

vi.mock('#utils/useItemFree/freeUseFromLine.js', () => ({
	freeUseFromLine,
	freeUseBlockedReason,
	canUseFreeLine: (action: { holderUuid: string }) => ownerOrGm(action.holderUuid),
}));

vi.mock('#utils/rolls/critDiceSaveLine.js', () => ({
	settleCritDiceLine,
	canSettleCritDiceLine: (action: { actorUuid: string }) => ownerOrGm(action.actorUuid),
}));

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const row = (holderUuid: string, holderName: string) => ({
	effectId: 'despair',
	holderUuid,
	holderName,
	name: 'Despair',
	img: 'icons/despair.svg',
	sourceName: 'Cultist',
	effect: {},
});

const ended = (id: string, holderUuid: string, holderName: string, at = 1): CardEvent => ({
	id,
	kind: 'effectEnded',
	img: 'icons/despair.svg',
	text: { key: 'NIMBLE.lastsUntil.chat.ended', data: { effect: 'Despair', name: holderName } },
	cause: { key: 'NIMBLE.chat.events.cause.source', data: { source: 'Cultist' } },
	action: { kind: 'undoEnd', row: row(holderUuid, holderName) },
	at,
});

const saveLine = (state: 'waiting' | 'kept'): CardEvent => ({
	id: 'save1',
	kind: 'saveRequest',
	img: 'icons/concentration.svg',
	text: { key: 'NIMBLE.chat.saveRequest.ask', data: { name: 'Tessa', effect: 'Concentration' } },
	action: {
		kind: 'saveRequest',
		holderUuid: 'Actor.tessa',
		holderName: 'Tessa',
		effectId: 'eConc',
		effectName: 'Concentration',
		save: 'strength',
		dc: 10,
		state,
	},
	at: 1,
});

const escapeLine = (state: 'waiting' | 'failed'): CardEvent => ({
	id: 'escape1',
	kind: 'escape',
	icon: 'fa-solid fa-person-running',
	text: {
		key: state === 'waiting' ? 'NIMBLE.escape.chat.tries' : 'NIMBLE.escape.chat.failed',
		data: { name: 'Tessa', effect: 'Grappled' },
	},
	action: {
		kind: 'escapeRuling',
		holderUuid: 'Actor.tessa',
		holderName: 'Tessa',
		effectId: 'grab',
		effectName: 'Grappled',
		state,
	},
	at: 1,
});

const poolLine = (id: string, at: number): CardEvent => ({
	id,
	kind: 'poolGain',
	icon: 'fa-solid fa-dice-d6',
	text: { key: 'NIMBLE.lastsUntil.chat.heading.rest', data: { name: `Tessa ${id}` } },
	at,
});

/** A card that re-renders on update, as `NimbleChatMessage#reactive` does. */
function makeCard(events: CardEvent[]) {
	let notify: () => void = () => undefined;
	const subscribe = createSubscriber((update) => {
		notify = update;
		return () => undefined;
	});
	const card = {
		id: 'card',
		type: 'feature',
		flags: { [SYSTEM_ID]: { events } } as Record<string, { events: CardEvent[] }>,
		system: {},
		get reactive() {
			subscribe();
			return card;
		},
		/** What an update from the GM does on this client. */
		updated(next: CardEvent[]) {
			card.flags = { [SYSTEM_ID]: { events: next } };
			notify();
		},
	};
	return card;
}

let previous: Record<string, unknown>;
let holders: Record<string, { isOwner: boolean; effects: Map<string, object> }>;

beforeEach(() => {
	vi.clearAllMocks();
	previous = { user: globals.game.user };
	holders = {
		'Actor.tessa': { isOwner: true, effects: new Map() },
		'Actor.goblin': { isOwner: false, effects: new Map() },
	};
	vi.stubGlobal(
		'fromUuidSync',
		vi.fn((uuid: string) => holders[uuid] ?? null),
	);
	globals.game.user = { isGM: true };
});

afterEach(() => {
	vi.unstubAllGlobals();
	globals.game.user = previous.user;
});

/** The first button of a line, not the fold buttons of the part. */
const lineButton = () => document.querySelector<HTMLElement>('.nimble-card-events__line button');
/** Text in a line, not in the names of the done lines. */
const LINE = { selector: '.nimble-card-events__line *' };
const lineText = (text: string | RegExp) => screen.getByText(text, LINE);
const queryLineText = (text: string | RegExp) => screen.queryByText(text, LINE);

function renderEvents(card: ReturnType<typeof makeCard>, labelled?: boolean) {
	const view = render(CardEvents, { props: { messageDocument: card as never, labelled } });
	openDoneLines(view.container);
	return view;
}

/** What Foundry does on every client when an effect is made. */
function effectCreated() {
	const calls = vi.mocked(Hooks.on).mock.calls as unknown as [string, () => void][];
	for (const [hook, callback] of calls) if (hook === 'createActiveEffect') callback();
}

describe('CardEvents', () => {
	it('shows nothing when the card has no events', () => {
		const { container } = renderEvents(makeCard([]));

		expect(container.querySelector('section')).toBeNull();
	});

	it('shows the label and a line for each event, in order, with its cause', () => {
		renderEvents(makeCard([ended('e1', 'Actor.tessa', 'Tessa', 1), poolLine('n1', 2)]));

		const strip = screen.getByRole('region', { name: 'Events' });
		const toggle = screen.getByRole('button', { name: /^Events 2/ });
		expect(toggle).toHaveAttribute('aria-expanded', 'true');
		expect(screen.getByRole('heading')).toContainElement(toggle);
		expect(strip).not.toHaveAttribute('aria-label');
		const lines = screen.getAllByRole('listitem');
		expect(lines.map((line) => line.dataset.eventKind)).toEqual(['effectEnded', 'poolGain']);
		expect(lines[0]).toHaveTextContent('Despair ended on Tessa');
		expect(lines[0]).toHaveTextContent('Cultist');
		expect(lines[1]).toHaveTextContent('Tessa n1 rested');
		expect(lines[1].querySelector('i.fa-dice-d6')).not.toBeNull();
	});

	it('a save line has a Roll button for the owner of the creature and the GM', async () => {
		renderEvents(makeCard([saveLine('waiting')]));

		const roll = screen.getByRole('button', { name: /Roll the STR save of Tessa/ });
		await fireEvent.click(roll);

		expect(rollRequestedSave).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'save1' }),
		);
	});

	it('a line whose save card is rolled has no second Roll', () => {
		const rolled = saveLine('waiting');
		(rolled.action as { saveMessageId?: string }).saveMessageId = 's1';
		renderEvents(makeCard([rolled]));

		expect(lineButton()).toBeNull();
		expect(lineText('Waiting for Tessa')).toBeInTheDocument();
	});

	it('other players see no line about a creature they do not own', () => {
		globals.game.user = { isGM: false };
		holders['Actor.tessa'].isOwner = false;
		renderEvents(makeCard([saveLine('waiting'), escapeLine('waiting')]));

		expect(screen.queryByRole('region', { name: 'Events' })).toBeNull();
		expect(queryLineText('Waiting for Tessa')).toBeNull();
	});

	it('an Escape with no DC has Escapes for the owner of the creature and the GM', async () => {
		renderEvents(makeCard([escapeLine('waiting')]));

		await fireEvent.click(screen.getByRole('button', { name: 'Tessa escapes Grappled' }));

		expect(screen.getByRole('button', { name: 'Tessa escapes Grappled' })).toHaveTextContent(
			'Escapes',
		);
		expect(endEscape).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'escape1' }),
		);
	});

	it('a failed Escape has no button', () => {
		renderEvents(makeCard([escapeLine('failed')]));

		expect(lineButton()).toBeNull();
		expect(lineText('Tessa fails to escape Grappled')).toBeInTheDocument();
	});

	it('a temp HP choice has Keep and Take for the owner, and nothing to click once made', async () => {
		const choice = (state: 'waiting' | 'kept'): CardEvent => ({
			id: 'temp1',
			kind: 'tempHpChoice',
			icon: 'fa-solid fa-shield-halved',
			text: { key: 'NIMBLE.chat.tempHpChoice.ask', data: { name: 'Tessa', had: 5, amount: 3 } },
			action: {
				kind: 'tempHpChoice',
				holderUuid: 'Actor.tessa',
				holderName: 'Tessa',
				had: 5,
				amount: 3,
				effectUuid: null,
				state,
			},
			at: 1,
		});
		const { unmount } = renderEvents(makeCard([choice('waiting')]));

		expect(screen.getByRole('button', { name: /keeps the 5 temp HP/ })).toHaveTextContent('Keep 5');
		await fireEvent.click(screen.getByRole('button', { name: /takes 3 temp HP/ }));
		expect(chooseTempHp).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'temp1' }),
			true,
		);
		unmount();

		renderEvents(makeCard([choice('kept')]));
		expect(lineButton()).toBeNull();
	});

	it('a turn damage line has Take Damage while it waits, Undo once dealt, and a badge once undone', async () => {
		const damage = (
			state: 'waiting' | 'dealt' | 'undone',
			holderUuid = 'Actor.tessa',
		): CardEvent => ({
			id: 'turnDamage1',
			kind: 'damage',
			icon: 'fa-solid fa-fire-flame-curved',
			text: {
				key: 'NIMBLE.chat.turnDamage.takes',
				data: {
					name: 'Tessa',
					damage: { key: 'NIMBLE.chat.turnDamage.plain', data: { amount: 7 } },
				},
			},
			action: {
				kind: 'turnDamage',
				holderUuid,
				holderName: 'Tessa',
				amount: 7,
				damageType: '',
				wounds: 0,
				sourceUuid: null,
				state,
			},
			at: 1,
		});
		globals.game.user = { isGM: false };

		const waiting = renderEvents(makeCard([damage('waiting')]));
		expect(lineText('Tessa takes 7 damage')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /Tessa takes the damage/ }));
		expect(takeTurnDamage).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'turnDamage1' }),
		);
		waiting.unmount();

		const dealt = renderEvents(makeCard([damage('dealt')]));
		await fireEvent.click(screen.getByRole('button', { name: /give back to Tessa/ }));
		expect(undoTurnDamage).toHaveBeenCalled();
		dealt.unmount();

		const other = renderEvents(makeCard([damage('dealt', 'Actor.goblin')]));
		expect(lineButton()).toBeNull();
		other.unmount();

		renderEvents(makeCard([damage('undone')]));
		expect(lineButton()).toBeNull();
		expect(screen.getByRole('status')).toHaveTextContent('Undone');
	});

	it('a waiting end has End for the owner of the holder, and no button once it is gone', async () => {
		const waitingEnd = (
			state: 'waiting' | 'ending' | 'gone',
			holderUuid = 'Actor.tessa',
		): CardEvent => ({
			id: 'wait1',
			kind: 'waitingEnd',
			icon: 'fa-solid fa-hourglass-half',
			text: {
				key: state === 'gone' ? 'NIMBLE.lastsUntil.chat.notOn' : 'NIMBLE.lastsUntil.chat.endsOn',
				data: { effect: 'Blinded', name: 'Tessa' },
			},
			action: {
				kind: 'waitingEnd',
				holderUuid,
				holderName: 'Tessa',
				effectId: 'blind',
				effectName: 'Blinded',
				state,
				end: { heading: { key: 'x' } },
			},
			at: 1,
		});
		globals.game.user = { isGM: false };

		const waiting = renderEvents(makeCard([waitingEnd('waiting')]));
		expect(lineText('Blinded ends on Tessa')).toBeInTheDocument();
		const end = screen.getByRole('button', { name: 'End Blinded on Tessa' });
		expect(end).toHaveTextContent('End');
		await fireEvent.click(end);
		expect(endWaiting).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'wait1' }),
		);
		waiting.unmount();

		const other = renderEvents(makeCard([waitingEnd('waiting', 'Actor.goblin')]));
		expect(lineButton()).toBeNull();
		other.unmount();

		const ending = renderEvents(makeCard([waitingEnd('ending')]));
		expect(lineButton()).toBeNull();
		ending.unmount();

		renderEvents(makeCard([waitingEnd('gone')]));
		expect(lineText('Blinded is no longer on Tessa')).toBeInTheDocument();
		expect(lineButton()).toBeNull();
	});

	it('a pool line has Empty while it waits, and no button once emptied', async () => {
		const poolWaits = (state: 'waiting' | 'emptied'): CardEvent => ({
			id: 'pool1',
			kind: 'emptyPool',
			icon: 'fa-solid fa-dice',
			text: { key: 'NIMBLE.chat.emptyPool.text', data: { pool: 'Fury Dice' } },
			action: {
				kind: 'emptyPool',
				holderUuid: 'Actor.tessa',
				holderName: 'Tessa',
				poolId: 'fury',
				poolLabel: 'Fury Dice',
				state,
			},
			at: 1,
		});

		const waiting = renderEvents(makeCard([poolWaits('waiting')]));
		await fireEvent.click(screen.getByRole('button', { name: 'Empty Fury Dice of Tessa' }));
		expect(emptyPoolFromLine).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'pool1' }),
		);
		waiting.unmount();

		renderEvents(makeCard([poolWaits('emptied')]));
		expect(lineButton()).toBeNull();
	});

	it('a free use line has Use while it waits, says why with no charge, and Used once used', async () => {
		const freeUse = (state: 'waiting' | 'used'): CardEvent => ({
			id: 'free1',
			kind: 'freeUse',
			img: 'rage.webp',
			text: { key: 'NIMBLE.chat.freeUse.one', data: { item: 'Rage' } },
			cause: { key: 'NIMBLE.rules.useItemFree.normalLine', data: { feature: 'Swiftshift' } },
			action: {
				kind: 'freeUse',
				holderUuid: 'Actor.tessa',
				holderName: 'Tessa',
				items: [{ identifier: 'rage', name: 'Rage', img: 'rage.webp', uuid: null }],
				free: { of: [], reason: { key: 'reason' }, chargePool: 'swift' },
				state,
			},
			at: 1,
		});

		const waiting = renderEvents(makeCard([freeUse('waiting')]));
		expect(lineText('Use Rage for free')).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Tessa: Use Rage for free' }));
		expect(freeUseFromLine).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'free1' }),
		);
		waiting.unmount();

		freeUseBlockedReason.mockReturnValue('No Swift charges left');
		const blocked = renderEvents(makeCard([freeUse('waiting')]));
		expect(lineButton()).toBeNull();
		expect(screen.getByRole('status').textContent).toContain('No Swift charges left');
		blocked.unmount();
		freeUseBlockedReason.mockReturnValue(null);

		const used = renderEvents(makeCard([freeUse('used')]));
		expect(lineButton()).toBeNull();
		expect(screen.getByRole('status').textContent).toContain('Used');
		used.unmount();

		globals.game.user = { isGM: false };
		holders['Actor.tessa'].isOwner = false;
		renderEvents(makeCard([freeUse('waiting')]));
		expect(lineButton()).toBeNull();
	});

	it('a free spell line reads its reason again when the creature gains a spell', async () => {
		const spellLine: CardEvent = {
			id: 'free2',
			kind: 'freeUse',
			icon: 'fa-solid fa-forward',
			text: { key: 'NIMBLE.chat.freeUse.cantrip' },
			action: {
				kind: 'freeUse',
				holderUuid: 'Actor.tessa',
				holderName: 'Tessa',
				items: [],
				spellTiers: { lowest: 0, highest: 0 },
				free: { of: ['mana'], reason: { key: 'reason' }, highestTier: 0 },
				state: 'waiting',
			},
			at: 1,
		};
		freeUseBlockedReason.mockReturnValue('No spell to cast: Cantrip');
		renderEvents(makeCard([spellLine]));
		expect(screen.getByRole('status').textContent).toContain('No spell to cast: Cantrip');

		freeUseBlockedReason.mockReturnValue(null);
		const calls = vi.mocked(Hooks.on).mock.calls as unknown as [string, () => void][];
		for (const [hook, callback] of calls) if (hook === 'createItem') callback();
		await tick();

		expect(screen.getByRole('button', { name: 'Tessa: Cast a Cantrip for free' })).toBeTruthy();
	});

	it('a crit dice save line has Apply while it waits, and no button once done', async () => {
		const critLine = (state: 'waiting' | 'done'): CardEvent => ({
			id: 'crit1',
			kind: 'critDiceSave',
			icon: 'fa-solid fa-dice-d20',
			text: { key: 'NIMBLE.chat.critDiceSave.max', data: { name: 'Tessa' } },
			action: {
				kind: 'critDiceSave',
				actorUuid: 'Actor.tessa',
				actorName: 'Tessa',
				saveMessageId: 'save',
				outcome: 'fail',
				state,
			},
			at: 1,
		});

		const waiting = renderEvents(makeCard([critLine('waiting')]));
		const apply = screen.getByRole('button', { name: 'Set the dice to their max' });
		expect(apply).toHaveTextContent('Apply');
		await fireEvent.click(apply);
		expect(settleCritDiceLine).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'crit1' }),
		);
		waiting.unmount();

		renderEvents(makeCard([critLine('done')]));
		expect(lineButton()).toBeNull();
	});

	it('a stack line has Apply while it waits, Undo once gained, and a badge once undone', async () => {
		const stackLine = (
			state: 'waiting' | 'gained' | 'undone',
			holderUuid = 'Actor.tessa',
		): CardEvent => ({
			id: 'stack1',
			kind: 'stackGain',
			icon: 'fa-solid fa-layer-group',
			text: {
				key: state === 'waiting' ? 'NIMBLE.chat.stackGain.has' : 'NIMBLE.chat.stackGain.gains',
				data: { name: 'Tessa', count: 3, stacked: 'Dazed', effect: 'Petrified' },
			},
			action: {
				kind: 'stackGain',
				holderUuid,
				holderName: 'Tessa',
				count: 3,
				stackedName: 'Dazed',
				gainedName: 'Petrified',
				state,
			},
			at: 1,
		});
		globals.game.user = { isGM: false };

		const waiting = renderEvents(makeCard([stackLine('waiting')]));
		expect(lineText('Tessa has 3 stacks of Dazed')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Apply Petrified to Tessa' }));
		expect(actOnStackGain).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'stack1' }),
		);
		waiting.unmount();

		const gained = renderEvents(makeCard([stackLine('gained')]));
		expect(lineText('Tessa gains Petrified: 3 stacks of Dazed')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /take Petrified off Tessa/ }));
		expect(actOnStackGain).toHaveBeenCalledTimes(2);
		gained.unmount();

		const other = renderEvents(makeCard([stackLine('gained', 'Actor.goblin')]));
		expect(lineButton()).toBeNull();
		other.unmount();

		renderEvents(makeCard([stackLine('undone')]));
		expect(lineButton()).toBeNull();
		expect(screen.getByRole('status')).toHaveTextContent('Undone');
	});

	it('a 0 HP line has Drop to 0 HP while it waits, Undo once dropped, and a badge once undone', async () => {
		const zeroLine = (
			state: 'waiting' | 'dropped' | 'undone',
			holderUuid = 'Actor.tessa',
		): CardEvent => ({
			id: 'zeroHp1',
			kind: 'healthState',
			icon: 'fa-solid fa-heart-crack',
			text: { key: 'NIMBLE.chat.zeroHpAtEnd.drops', data: { name: 'Tessa' } },
			cause: { key: 'NIMBLE.chat.zeroHpAtEnd.cause', data: { effect: 'Dragonform' } },
			action: {
				kind: 'zeroHp',
				holderUuid,
				holderName: 'Tessa',
				effectName: 'Dragonform',
				state,
			},
			at: 1,
		});
		globals.game.user = { isGM: false };

		const waiting = renderEvents(makeCard([zeroLine('waiting')]));
		expect(lineText('Tessa drops to 0 HP')).toBeInTheDocument();
		const drop = screen.getByRole('button', { name: 'Tessa drops to 0 HP: Dragonform ended' });
		expect(drop).toHaveTextContent('Drop to 0 HP');
		await fireEvent.click(drop);
		expect(actOnZeroHp).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'card' }),
			expect.objectContaining({ id: 'zeroHp1' }),
		);
		waiting.unmount();

		const dropped = renderEvents(makeCard([zeroLine('dropped')]));
		await fireEvent.click(screen.getByRole('button', { name: /give back to Tessa the HP/ }));
		expect(actOnZeroHp).toHaveBeenCalledTimes(2);
		dropped.unmount();

		const other = renderEvents(makeCard([zeroLine('dropped', 'Actor.goblin')]));
		expect(lineButton()).toBeNull();
		other.unmount();

		renderEvents(makeCard([zeroLine('undone')]));
		expect(lineButton()).toBeNull();
		expect(screen.getByRole('status')).toHaveTextContent('Undone');
	});

	it('a strip with no heading names itself', () => {
		renderEvents(makeCard([poolLine('n1', 1)]), false);

		const strip = screen.getByRole('region', { name: 'Events' });
		expect(screen.queryByRole('heading')).toBeNull();
		expect(strip).not.toHaveAttribute('aria-labelledby');
	});

	it('a line added later shows without a reload', async () => {
		const card = makeCard([poolLine('n1', 1)]);
		renderEvents(card);

		card.updated([poolLine('n1', 1), poolLine('n2', 2)]);
		await tick();

		expect(screen.getAllByRole('listitem')).toHaveLength(2);
		expect(lineText('Tessa n2 rested')).toBeInTheDocument();
	});

	it('a GM can undo every ended effect', () => {
		renderEvents(
			makeCard([ended('e1', 'Actor.tessa', 'Tessa'), ended('e2', 'Actor.goblin', 'Goblin')]),
		);

		expect(screen.getAllByRole('button', { name: /^Undo/ })).toHaveLength(2);
	});

	it('a player can undo only on a creature they own', () => {
		globals.game.user = { isGM: false };

		renderEvents(
			makeCard([ended('e1', 'Actor.tessa', 'Tessa'), ended('e2', 'Actor.goblin', 'Goblin')]),
		);

		expect(screen.getAllByRole('button', { name: /^Undo/ })).toHaveLength(1);
		expect(
			screen.getByRole('button', { name: 'Undo: put Despair back on Tessa' }),
		).toBeInTheDocument();
	});

	it('Undo puts that effect back', async () => {
		renderEvents(makeCard([ended('e1', 'Actor.tessa', 'Tessa')]));

		await fireEvent.click(screen.getByRole('button', { name: 'Undo: put Despair back on Tessa' }));

		expect(undoEndedEffect).toHaveBeenCalledWith(row('Actor.tessa', 'Tessa'));
	});

	it.each([
		['says no', async () => false],
		['fails', async () => Promise.reject(new Error('gone'))],
	])('Undo that %s tells the user', async (_name, result) => {
		undoEndedEffect.mockImplementationOnce(result);
		renderEvents(makeCard([ended('e1', 'Actor.tessa', 'Tessa')]));

		await fireEvent.click(screen.getByRole('button', { name: 'Undo: put Despair back on Tessa' }));
		await tick();

		expect(ui.notifications?.warn).toHaveBeenCalledWith('Could not put Despair back on Tessa.');
	});

	it('Undo that works tells nothing', async () => {
		renderEvents(makeCard([ended('e1', 'Actor.tessa', 'Tessa')]));

		await fireEvent.click(screen.getByRole('button', { name: 'Undo: put Despair back on Tessa' }));
		await tick();

		expect(ui.notifications?.warn).not.toHaveBeenCalled();
	});

	it('after Undo, the focus moves to the line that tells where the effect is', async () => {
		undoEndedEffect.mockImplementationOnce(async () => {
			holders['Actor.tessa'].effects.set('despair', {});
			effectCreated();
			return true;
		});
		renderEvents(makeCard([ended('e1', 'Actor.tessa', 'Tessa')]));
		const button = screen.getByRole('button', { name: 'Undo: put Despair back on Tessa' });
		button.focus();

		await fireEvent.click(button);
		await tick();

		const status = screen.getByRole('status');
		expect(status).toHaveTextContent('On Tessa');
		expect(status).toHaveFocus();
	});

	it('a second click while Undo runs does nothing', async () => {
		let finish: (value: boolean) => void = () => undefined;
		undoEndedEffect.mockImplementationOnce(
			() => new Promise<boolean>((resolve) => (finish = resolve)),
		);
		renderEvents(makeCard([ended('e1', 'Actor.tessa', 'Tessa')]));
		const button = screen.getByRole('button', { name: 'Undo: put Despair back on Tessa' });

		await fireEvent.click(button);
		await fireEvent.click(button);

		expect(button).toHaveAttribute('aria-disabled', 'true');
		expect(undoEndedEffect).toHaveBeenCalledTimes(1);
		finish(true);
	});

	it('the cause line keeps its stored words', () => {
		const event = ended('e1', 'Actor.tessa', 'Tessa');
		event.cause = { key: 'an enemy hit you' };
		renderEvents(makeCard([event]));

		expect(lineText('an enemy hit you')).toHaveClass('nimble-card-events__cause');
	});

	it('an effect that is back on its creature shows where, with no Undo', () => {
		holders['Actor.tessa'].effects.set('despair', {});

		renderEvents(makeCard([ended('e1', 'Actor.tessa', 'Tessa')]));

		expect(screen.getByRole('status')).toHaveTextContent('On Tessa');
		expect(lineButton()).toBeNull();
	});
});

describe('CardEvents movement line', () => {
	const offer = {
		id: 'line.hero',
		nodeId: 'line',
		tokenUuid: 'Scene.s.Token.hero',
		name: 'Hero',
		kind: 'free' as const,
		spaces: 6,
		ignoreDifficultTerrain: false,
		state: 'open' as const,
		usedBy: null,
		movedSpaces: null,
		stopped: false,
		conditional: false,
	};
	const moveLine: CardEvent = {
		id: 'movementOffer.line',
		kind: 'movementOffer',
		img: 'icons/charge.svg',
		text: { key: 'NIMBLE.chat.events.movementOffer.text', data: { name: 'Charge' } },
		action: {
			kind: 'movementOffer',
			node: {
				id: 'line',
				type: 'move',
				kind: 'free',
				recipient: 'self',
				distance: '6',
				distanceBySize: {},
				ignoreDifficultTerrain: false,
				direction: 'any',
				parentContext: null,
				parentNode: null,
			},
			offers: [offer],
		},
		at: 1,
	};

	it('shows the move and each creature it is for, from the offers the card stores', () => {
		const card = makeCard([moveLine]) as ReturnType<typeof makeCard> & { system: object };
		card.system = { movementOffers: [offer] };
		render(CardEvents, { props: { messageDocument: card as never } });

		const [line] = screen.getAllByRole('listitem');
		expect(line).toHaveAttribute('data-event-kind', 'movementOffer');
		expect(line.querySelector('.nimble-card-events__text')).toHaveTextContent('Charge');
		const move = line.querySelector('.nimble-card-events__move .nimble-move-node');
		expect(move).not.toBeNull();
		expect(move).toHaveTextContent('Hero');
	});
});

describe('the folds of the Events part', () => {
	/** A card of its own: the folds are kept per card on this client. */
	function renderFresh(id: string, events: CardEvent[]) {
		const card = Object.assign(makeCard(events), { id });
		return render(CardEvents, { props: { messageDocument: card as never } });
	}

	it('shows the lines that wait, and folds the others behind one line that names them', async () => {
		renderFresh('fold1', [
			ended('e1', 'Actor.tessa', 'Tessa', 1),
			saveLine('waiting'),
			poolLine('n1', 2),
		]);

		const lines = () => screen.getAllByRole('listitem').map((line) => line.dataset.eventKind);
		expect(lines()).toEqual(['saveRequest']);
		const done = screen.getByRole('button', { name: /^Done \(2\):/ });
		expect(done).toHaveTextContent('Done (2): Despair ended, Tessa n1 rested');
		expect(done).toHaveAttribute('aria-expanded', 'false');

		await fireEvent.click(done);

		expect(lines()).toEqual(['saveRequest', 'effectEnded', 'poolGain']);
		expect(done).toHaveAttribute('aria-expanded', 'true');
	});

	it('the heading folds the whole part to one line that counts what waits', async () => {
		renderFresh('fold2', [saveLine('waiting'), poolLine('n1', 2)]);
		const toggle = screen.getByRole('button', { name: /^Events 2/ });
		expect(toggle).toHaveTextContent('1 left');

		await fireEvent.click(toggle);

		expect(toggle).toHaveAttribute('aria-expanded', 'false');
		expect(screen.queryAllByRole('listitem')).toEqual([]);
		expect(screen.queryByRole('button', { name: /^Done/ })).toBeNull();
		expect(toggle.querySelectorAll('.nimble-card-events__plate')).toHaveLength(2);
	});

	it('has no Done line when every line waits, and no count when none waits', () => {
		renderFresh('fold3', [saveLine('waiting')]);
		expect(screen.queryByRole('button', { name: /^Done/ })).toBeNull();
		cleanup();

		renderFresh('fold4', [poolLine('n1', 2)]);
		expect(screen.getByRole('button', { name: /^Events 1/ })).not.toHaveTextContent('left');
	});
});
