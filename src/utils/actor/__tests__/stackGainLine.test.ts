import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { CardEvent, StackGainAction } from '#types/cardEvent.d.ts';
import type { StackReached } from '#types/effectPayload.d.ts';
import { UNDO_APPLICATION_OPTION } from '#utils/actor/effectStacks.js';

const replaceCardEvent = vi.fn(async (..._args: unknown[]) => true);
const applyEffectToActor = vi.fn();
const addCardEvents = vi.fn(async (..._args: unknown[]) => true);
const addMomentEvents = vi.fn(async (..._args: unknown[]) => true);

let line: typeof import('../stackGainLine.js');
let stackGainEvent: typeof import('../stackGainEvent.js').stackGainEvent;
let postStackGain: typeof import('../stackGainEvent.js').postStackGain;

const tessa = { uuid: 'Actor.tessa', name: 'Tessa', isOwner: true };
const card = { id: 'gaze-card' };
const gained = { name: 'Petrified', statuses: ['petrified'] };
const reached = (fields: Partial<StackReached> = {}): StackReached => ({
	count: 3,
	stackedName: 'Dazed',
	gainedName: 'Petrified',
	img: 'petrified.svg',
	...fields,
});

const replaced = () => replaceCardEvent.mock.calls.at(-1)?.[2] as CardEvent;

beforeEach(async () => {
	replaceCardEvent.mockClear();
	addCardEvents.mockClear();
	addMomentEvents.mockClear();
	applyEffectToActor.mockReset().mockResolvedValue({
		effectUuid: 'Actor.tessa.ActiveEffect.stone',
		actorName: 'Tessa',
	});
	vi.resetModules();
	vi.doMock('#utils/chat/cardEvents.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		replaceCardEvent,
		addCardEvents,
		addMomentEvents,
	}));
	vi.doMock('#utils/actor/applyEffectToActor.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		applyEffectToActor,
	}));
	line = await import('../stackGainLine.js');
	({ stackGainEvent, postStackGain } = await import('../stackGainEvent.js'));
	vi.doUnmock('#utils/chat/cardEvents.js');
	vi.doUnmock('#utils/actor/applyEffectToActor.js');
	vi.stubGlobal(
		'fromUuidSync',
		vi.fn(() => tessa),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('stackGainEvent', () => {
	it('says what the holder gained, with Undo', () => {
		const event = stackGainEvent(
			tessa,
			reached({ gainedUuid: 'Actor.tessa.ActiveEffect.stone' }),
			5,
		);

		expect(event).toMatchObject({
			id: 'stackGain.Actor.tessa.5',
			kind: 'stackGain',
			img: 'petrified.svg',
			text: {
				key: 'NIMBLE.chat.stackGain.gains',
				data: {
					name: 'Tessa',
					effect: { link: { name: 'Petrified', uuid: 'Actor.tessa.ActiveEffect.stone' } },
					count: 3,
					stacked: 'Dazed',
				},
			},
			action: { kind: 'stackGain', state: 'gained', gainedUuid: 'Actor.tessa.ActiveEffect.stone' },
		});
	});

	it('with Feature Effects off, says the count and waits for a click', () => {
		const payload = { data: gained, sourceItemUuid: null, sourceActorUuid: null };
		const event = stackGainEvent(tessa, reached({ payload }), 5);

		expect(event.text).toEqual({
			key: 'NIMBLE.chat.stackGain.has',
			data: { name: 'Tessa', count: 3, stacked: 'Dazed' },
		});
		expect(event.action).toMatchObject({ state: 'waiting', payload });
	});

	it('with no effect to gain, only says the count', () => {
		const event = stackGainEvent(tessa, reached({ gainedName: '', img: undefined }), 5);

		expect(event.text.key).toBe('NIMBLE.chat.stackGain.has');
		expect(event).not.toHaveProperty('action');
		expect(event.icon).toBe('fa-solid fa-layer-group');
	});
});

describe('the clicks of the line', () => {
	const waiting = () =>
		stackGainEvent(
			tessa,
			reached({ payload: { data: gained, sourceItemUuid: null, sourceActorUuid: null } }),
			5,
		);

	it('a click on a waiting line puts the effect on, and the line says so', async () => {
		await line.actOnStackGain(card, waiting());

		expect(applyEffectToActor).toHaveBeenCalledWith(tessa, {
			data: gained,
			sourceItemUuid: null,
			sourceActorUuid: null,
		});
		expect(replaced().text.key).toBe('NIMBLE.chat.stackGain.gains');
		expect(replaced().action).toMatchObject({
			state: 'gained',
			gainedUuid: 'Actor.tessa.ActiveEffect.stone',
		});
	});

	it('Undo takes the gained effect off', async () => {
		const stone = { delete: vi.fn(async () => undefined) };
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) => (uuid === 'Actor.tessa' ? tessa : stone)),
		);
		const event = stackGainEvent(
			tessa,
			reached({ gainedUuid: 'Actor.tessa.ActiveEffect.stone' }),
			5,
		);

		await line.actOnStackGain(card, event);

		expect(stone.delete).toHaveBeenCalledWith({ [UNDO_APPLICATION_OPTION]: true });
		expect((replaced().action as StackGainAction).state).toBe('undone');
	});

	it('only the owner of the creature or a GM can click', () => {
		const action = waiting().action as StackGainAction;
		expect(line.canActOnStackGain(action)).toBe(true);

		vi.stubGlobal(
			'fromUuidSync',
			vi.fn(() => ({ ...tessa, isOwner: false })),
		);
		expect(line.canActOnStackGain(action)).toBe(false);
	});
});

describe('gainedLineOf', () => {
	it('finds the gained line of an "At N stacks" effect on a card, and no undone one', () => {
		const stone = 'Actor.tessa.ActiveEffect.stone';
		const gained = stackGainEvent(tessa, reached({ gainedUuid: stone }), 5);
		const other = stackGainEvent(tessa, reached({ gainedUuid: 'Actor.tessa.ActiveEffect.x' }), 6);
		const undone = {
			...gained,
			id: 'undone',
			action: { ...(gained.action as StackGainAction), state: 'undone' as const },
		};
		const host = (events: CardEvent[]) => ({ flags: { [SYSTEM_ID]: { events } } });

		expect(line.gainedLineOf(host([other, gained]), stone)).toBe(gained);
		expect(line.gainedLineOf(host([undone, other]), stone)).toBeUndefined();
	});
});

describe('postStackGain', () => {
	const holder = { uuid: 'Actor.hero', name: 'Tessa' };
	const countOnly: StackReached = { count: 3, stackedName: 'Bleed', gainedName: 'Faint' };
	const gainedFaint: StackReached = { ...countOnly, gainedUuid: 'Actor.hero.ActiveEffect.faint' };

	it('with no card that caused the stack, a count with nothing to gain posts no card', async () => {
		expect(await postStackGain(holder, countOnly, null)).toBe(false);

		expect(addMomentEvents).not.toHaveBeenCalled();
		expect(addCardEvents).not.toHaveBeenCalled();
	});

	it('a count with nothing to gain still goes on the card that caused the stack', async () => {
		const card = { id: 'card' };
		const stub = game as unknown as { messages: unknown };
		const messages = stub.messages;
		stub.messages = { get: (id: string) => (id === 'card' ? card : undefined) };
		try {
			await postStackGain(holder, countOnly, 'card');
		} finally {
			stub.messages = messages;
		}

		expect(addCardEvents).toHaveBeenCalledWith(card, [
			expect.not.objectContaining({ action: expect.anything() }),
		]);
		expect(addMomentEvents).not.toHaveBeenCalled();
	});

	it('with no card that caused the stack, a gained effect gets a card of its own, with Undo', async () => {
		await postStackGain(holder, gainedFaint, null);

		expect(addMomentEvents).toHaveBeenCalledTimes(1);
		expect(addMomentEvents.mock.calls[0][1]).toEqual([
			expect.objectContaining({ action: expect.objectContaining({ state: 'gained' }) }),
		]);
	});
});
