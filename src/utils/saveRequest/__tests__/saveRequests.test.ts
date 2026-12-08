import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { InlineUseFixture } from '../../../../tests/fixtures/inlineUse.js';

// Setup loads these modules before a hoisted mock could apply.
const replaceCardEvent = vi.fn(async () => true);
const addCardEvents = vi.fn(async () => true);
const endEffects = vi.fn(async () => {});
const undoEndedEffect = vi.fn(async () => true);
const waitEndEffects = vi.fn(async (..._args: unknown[]) => true);
vi.resetModules();
const cardEvents = await vi.importActual<typeof import('#utils/chat/cardEvents.js')>(
	'#utils/chat/cardEvents.js',
);
vi.doMock('#utils/chat/cardEvents.js', () => ({ ...cardEvents, addCardEvents, replaceCardEvent }));
vi.doMock('#utils/lastsUntil/endEffects.js', () => ({ endEffects, undoEndedEffect }));
vi.doMock('#utils/lastsUntil/waitEndEffects.js', () => ({ waitEndEffects }));
const {
	canRollRequest,
	followSaveRequest,
	releaseSaveRequest,
	requestedSaveNote,
	requestSaves,
	rollRequestedSave,
	saveRequestEvents,
} = await import('../saveRequests.js');
const { inlineUseFixture } = await import('../../../../tests/fixtures/inlineUse.js');

const concentrating = {
	id: 'eConc',
	name: 'Concentration',
	img: 'concentration.svg',
	active: true,
	statuses: new Set(['concentration']),
	system: {
		rules: [
			{ id: 'r1', type: 'saveOnEvent', event: 'critReceived', saveType: 'strength', saveDC: '10' },
		],
	},
};
const tessa = {
	uuid: 'Actor.tessa',
	name: 'Tessa',
	effects: Object.assign([concentrating], {
		get: (id: string) => (id === 'eConc' ? concentrating : undefined),
	}),
	getRollData: () => ({}),
	rollSavingThrowToChat: vi.fn(async () => ({ id: 's1' })),
};

describe('save requests', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		(globalThis as { fromUuidSync?: unknown }).fromUuidSync = vi.fn(() => tessa);
	});

	it('a crit asks each rule of that event for a save line', () => {
		const [line] = saveRequestEvents(tessa as never, 'critReceived', 5);

		expect(line).toMatchObject({
			kind: 'saveRequest',
			text: {
				key: 'NIMBLE.chat.saveRequest.ask',
				data: {
					name: 'Tessa',
					effect: { link: { name: 'Concentration', uuid: 'Actor.tessa.ActiveEffect.eConc' } },
				},
			},
			action: {
				kind: 'saveRequest',
				effectId: 'eConc',
				save: 'strength',
				dc: 10,
				state: 'waiting',
			},
			at: 5,
		});
		expect(saveRequestEvents(tessa as never, 'takeDamage')).toEqual([]);
	});

	it('skips a rule that is off, a prepared rule whose predicate fails, and an inactive effect', () => {
		const rule = { id: 'r1', type: 'saveOnEvent', event: 'critReceived', saveType: 'will' };
		const effectWith = (rules: unknown, active = true) => ({ ...concentrating, active, rules });
		const holderOf = (effect: object) => ({
			...tessa,
			effects: Object.assign([effect], { get: () => effect }),
		});
		const prepared = (test: boolean, dc = 13) =>
			new Map([['r1', { ...rule, dc, test: () => test }]]);

		const off = holderOf({ ...concentrating, system: { rules: [{ ...rule, disabled: true }] } });
		expect(saveRequestEvents(off as never, 'critReceived')).toEqual([]);
		const failing = holderOf(effectWith(prepared(false)));
		expect(saveRequestEvents(failing as never, 'critReceived')).toEqual([]);
		const inactive = holderOf(effectWith(prepared(true), false));
		expect(saveRequestEvents(inactive as never, 'critReceived')).toEqual([]);
		const [line] = saveRequestEvents(holderOf(effectWith(prepared(true))) as never, 'critReceived');
		expect(line?.action).toMatchObject({ save: 'will', dc: 13 });
	});

	it('the lines go on the card that caused the event', async () => {
		await requestSaves({ id: 'm1' }, tessa as never, 'critReceived');
		expect(addCardEvents).toHaveBeenCalledWith({ id: 'm1' }, [
			expect.objectContaining({ kind: 'saveRequest' }),
		]);

		await requestSaves({ id: 'm1' }, tessa as never, 'takeDamage');
		expect(addCardEvents).toHaveBeenCalledTimes(1);
	});

	it('Roll makes a save card that names its line', async () => {
		const [line] = saveRequestEvents(tessa as never, 'critReceived', 5);

		expect(await rollRequestedSave({ id: 'm1' }, line)).toBe(true);
		expect(tessa.rollSavingThrowToChat).toHaveBeenCalledWith('strength', {
			dc: 10,
			cardFlags: { saveRequest: { messageId: 'm1', event: line } },
			rollTags: ['save:keep', 'save:keep:concentration'],
		});
	});

	it('a save card names the effect that asked for it', () => {
		const [line] = saveRequestEvents(tessa as never, 'critReceived', 5);
		const saveCard = { flags: { [SYSTEM_ID]: { saveRequest: { messageId: 'm1', event: line } } } };

		expect(requestedSaveNote(saveCard)).toBe('Tessa saves to keep Concentration');
		expect(requestedSaveNote({ flags: {} })).toBeNull();
	});

	it('the save card also names the item of the effect when its name is not the effect name', () => {
		const fromSpell = { ...concentrating, origin: 'Actor.tessa.Item.flame' };
		const caster = {
			...tessa,
			effects: Object.assign([fromSpell], { get: () => fromSpell }),
		};
		(globalThis as { fromUuidSync?: unknown }).fromUuidSync = vi.fn((uuid: string) =>
			uuid === 'Actor.tessa.Item.flame' ? { documentName: 'Item', name: 'Flame Barrier' } : caster,
		);
		const [line] = saveRequestEvents(caster as never, 'critReceived', 5);
		const saveCard = { flags: { [SYSTEM_ID]: { saveRequest: { messageId: 'm1', event: line } } } };

		expect(requestedSaveNote(saveCard)).toBe('Tessa saves to keep Concentration - Flame Barrier');
	});

	it('a line that has its save card is rolled no more', async () => {
		const [line] = saveRequestEvents(tessa as never, 'critReceived', 5);
		const answered = { ...line, action: { ...line.action, saveMessageId: 's1' } };

		expect(canRollRequest(answered.action as never)).toBe(false);
		expect(await rollRequestedSave({ id: 'm1' }, answered as never)).toBe(false);
		expect(tessa.rollSavingThrowToChat).not.toHaveBeenCalled();
	});

	describe('the line follows its save card', () => {
		const [line] = saveRequestEvents(tessa as never, 'critReceived', 5);
		const endedLine = {
			id: 'effectEnded.Actor.tessa.eConc.9',
			kind: 'effectEnded',
			icon: 'x',
			text: { key: 'ended' },
			action: { kind: 'undoEnd', row: { effectId: 'eConc', holderUuid: 'Actor.tessa' } },
			at: 9,
		};
		let card: {
			id: string;
			type: string;
			flags: Record<string, any>;
			update: ReturnType<typeof vi.fn>;
		};
		const saveCard = (id: string, total: number) => ({
			id,
			rolls: [{ total }],
			flags: { [SYSTEM_ID]: { saveRequest: { messageId: 'm1', event: line } } },
		});
		let saves: Record<string, ReturnType<typeof saveCard>>;

		beforeEach(() => {
			card = {
				id: 'm1',
				type: 'feature',
				flags: { [SYSTEM_ID]: { events: [line] } },
				update: vi.fn(async (changes: Record<string, string>) => {
					for (const [path, value] of Object.entries(changes)) {
						foundry.utils.setProperty(card, path, value);
					}
				}),
			};
			saves = { s1: saveCard('s1', 14), s2: saveCard('s2', 6) };
			(game as { messages?: unknown }).messages = {
				get: (id: string) => (id === 'm1' ? card : saves[id]),
			};
		});

		it('a pass keeps the effect, and the line says so', async () => {
			await followSaveRequest({ messageId: 's1', outcome: 'pass' });

			expect(endEffects).not.toHaveBeenCalled();
			expect(replaceCardEvent).toHaveBeenCalledWith(
				card,
				line.id,
				expect.objectContaining({
					text: expect.objectContaining({ key: 'NIMBLE.chat.saveRequest.kept' }),
					action: expect.objectContaining({ state: 'kept', total: 14, saveMessageId: 's1' }),
				}),
			);
		});

		it('a fail ends the effect, with its ended line on the same card', async () => {
			saves.s1.rolls = [{ total: 6 }];
			await followSaveRequest({ messageId: 's1', outcome: 'fail' });

			expect(replaceCardEvent).toHaveBeenCalledWith(card, line.id, null);
			expect(endEffects).toHaveBeenCalledWith(
				[concentrating],
				expect.objectContaining({ hostId: 'm1' }),
				undefined,
			);
		});

		it('a reroll that turns the fail into a pass puts the effect back in place of its ended line', async () => {
			card.flags[SYSTEM_ID].events = [endedLine];
			await followSaveRequest({ messageId: 's1', outcome: 'pass' });

			expect(undoEndedEffect).toHaveBeenCalledWith(endedLine.action.row);
			expect(replaceCardEvent).toHaveBeenCalledWith(
				card,
				endedLine.id,
				expect.objectContaining({
					id: line.id,
					action: expect.objectContaining({ state: 'kept' }),
				}),
			);
		});

		it('a result that is no longer known waits again, with no second Roll', async () => {
			await followSaveRequest({ messageId: 's1', outcome: 'unknown' });

			expect(replaceCardEvent).toHaveBeenCalledWith(
				card,
				line.id,
				expect.objectContaining({
					action: expect.objectContaining({ state: 'waiting', saveMessageId: 's1' }),
				}),
			);
		});

		it('only the first save card rolled for the line counts', async () => {
			await followSaveRequest({ messageId: 's1', outcome: 'pass' });
			await followSaveRequest({ messageId: 's2', outcome: 'fail' });

			expect(replaceCardEvent).toHaveBeenCalledTimes(1);
			expect(endEffects).not.toHaveBeenCalled();
		});

		it('a card with no line link is not a save request', async () => {
			saves.s1.flags = { [SYSTEM_ID]: {} } as never;
			expect(await followSaveRequest({ messageId: 's1', outcome: 'fail' })).toBe(false);
			expect(card.update).not.toHaveBeenCalled();
			expect(replaceCardEvent).not.toHaveBeenCalled();
		});

		it('a reroll that fails again changes nothing', async () => {
			card.flags[SYSTEM_ID].events = [endedLine];
			await followSaveRequest({ messageId: 's1', outcome: 'fail' });

			expect(replaceCardEvent).not.toHaveBeenCalled();
			expect(endEffects).not.toHaveBeenCalled();
		});

		describe('when its save card is deleted', () => {
			const waiting = { ...line, action: { ...line.action, saveMessageId: 's1' } };
			const bind = (id: string) => {
				card.flags[SYSTEM_ID].saveRequestRolls = { [line.id.replaceAll('.', '_')]: id };
			};

			it('a line that waits can be rolled again', async () => {
				card.flags[SYSTEM_ID].events = [waiting];
				bind('s1');

				expect(await releaseSaveRequest(saves.s1)).toBe(true);
				expect(replaceCardEvent).toHaveBeenCalledWith(card, line.id, {
					...line,
					action: line.action,
				});
			});

			it('a line with a result keeps it, and another card frees nothing', async () => {
				card.flags[SYSTEM_ID].events = [
					{ ...waiting, action: { ...waiting.action, state: 'kept' } },
				];
				bind('s1');
				expect(await releaseSaveRequest(saves.s1)).toBe(false);

				card.flags[SYSTEM_ID].events = [waiting];
				expect(await releaseSaveRequest(saves.s2)).toBe(false);
				expect(replaceCardEvent).not.toHaveBeenCalled();
			});
		});
	});
});

describe('save requests on an Inline Use', () => {
	let fixture: InlineUseFixture;
	let wasActiveGM: boolean | undefined;
	const user = () => game.user as { isActiveGM?: boolean };

	beforeEach(() => {
		vi.clearAllMocks();
		(globalThis as { fromUuidSync?: unknown }).fromUuidSync = vi.fn(() => tessa);
		wasActiveGM = user().isActiveGM;
		user().isActiveGM = true;
		addCardEvents.mockImplementation(cardEvents.addCardEvents as never);
		replaceCardEvent.mockImplementation(cardEvents.replaceCardEvent as never);
		fixture = inlineUseFixture({ type: 'feature', system: {} });
	});

	afterEach(() => {
		fixture.restore();
		user().isActiveGM = wasActiveGM;
		addCardEvents.mockImplementation(async () => true);
		replaceCardEvent.mockImplementation(async () => true);
	});

	const hostLines = () => fixture.host.flags[SYSTEM_ID].events as Array<Record<string, any>>;

	it('the save lines of the use go on its host card', async () => {
		await requestSaves(fixture.use, tessa as never, 'critReceived');

		expect(hostLines()).toEqual([expect.objectContaining({ kind: 'saveRequest' })]);
		expect(fixture.stored().flags?.[SYSTEM_ID]?.events).toBeUndefined();
	});

	it('a save rolled from that line writes its result on the host card', async () => {
		await requestSaves(fixture.use, tessa as never, 'critReceived');
		const [line] = hostLines();

		await rollRequestedSave(fixture.host, line as never);
		const calls = tessa.rollSavingThrowToChat.mock.calls as unknown as Array<
			[string, { cardFlags: Record<string, unknown> }]
		>;
		const { cardFlags } = calls[0][1];
		const saveCard = { id: 's1', rolls: [{ total: 14 }], flags: { [SYSTEM_ID]: cardFlags } };
		const messages = game.messages as unknown as { get(id: string): unknown };
		const hostOf = messages.get.bind(messages);
		messages.get = (id: string) => (id === 's1' ? saveCard : hostOf(id));
		await followSaveRequest({ messageId: 's1', outcome: 'pass' });

		expect(hostLines()).toEqual([
			expect.objectContaining({
				id: line.id,
				action: expect.objectContaining({ state: 'kept', total: 14, saveMessageId: 's1' }),
			}),
		]);
	});
});

describe('a failed requested save with Feature Effects off', () => {
	const concentratingOnDamage = {
		id: 'eConc',
		name: 'Concentration',
		active: true,
		statuses: new Set(['concentration']),
		system: {
			rules: [
				{ id: 'r1', type: 'saveOnEvent', event: 'takeDamage', saveType: 'strength', saveDC: '10' },
			],
		},
	};
	const damagedTessa = {
		uuid: 'Actor.tessa',
		name: 'Tessa',
		effects: Object.assign([concentratingOnDamage], {
			get: (id: string) => (id === 'eConc' ? concentratingOnDamage : undefined),
		}),
		getRollData: () => ({}),
		rollSavingThrowToChat: vi.fn(async () => ({})),
	};

	const [line] = saveRequestEvents(damagedTessa as never, 'takeDamage', 5);
	const waitingEnd = {
		id: 'waitingEnd.Actor.tessa.eConc.9',
		kind: 'waitingEnd',
		icon: 'x',
		text: { key: 'NIMBLE.lastsUntil.chat.endsOn' },
		action: {
			kind: 'waitingEnd',
			holderUuid: 'Actor.tessa',
			holderName: 'Tessa',
			effectId: 'eConc',
			effectName: 'Concentration',
			state: 'waiting',
			end: { heading: { key: 'x' }, hostId: 'm1' },
		},
		at: 9,
	};

	let card: { id: string; flags: Record<string, any>; update: ReturnType<typeof vi.fn> };
	const stub = globalThis as unknown as { game: Record<string, unknown> };
	let savedSettings: unknown;

	beforeEach(() => {
		vi.clearAllMocks();
		savedSettings = stub.game.settings;
		stub.game.settings = { get: () => false };
		vi.stubGlobal('fromUuidSync', () => damagedTessa);
		card = {
			id: 'm1',
			flags: { [SYSTEM_ID]: { events: [line] } },
			update: vi.fn(async (changes: Record<string, string>) => {
				for (const [path, value] of Object.entries(changes)) {
					foundry.utils.setProperty(card, path, value);
				}
			}),
		};
		const save = {
			id: 's1',
			rolls: [{ total: 6 }],
			flags: { [SYSTEM_ID]: { saveRequest: { messageId: 'm1', event: line } } },
		};
		stub.game.messages = { get: (id: string) => (id === 'm1' ? card : save) };
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		stub.game.settings = savedSettings;
	});

	it('ends nothing: the card of the line gets the waiting line with End', async () => {
		await followSaveRequest({ messageId: 's1', outcome: 'fail' });

		expect(replaceCardEvent).toHaveBeenCalledWith(card, line.id, null);
		expect(endEffects).not.toHaveBeenCalled();
		expect(waitEndEffects).toHaveBeenCalledWith(
			[concentratingOnDamage],
			{
				heading: line.text,
				hostId: 'm1',
				reason: {
					key: 'NIMBLE.chat.saveRequest.rolled',
					data: { save: { key: 'NIMBLE.effectSheet.escape.saves.strength' }, total: 6, dc: 10 },
				},
			},
			undefined,
			{},
		);
	});

	it('a reroll to a pass puts the kept line in place of the waiting line', async () => {
		card.flags[SYSTEM_ID].events = [waitingEnd];

		await followSaveRequest({ messageId: 's1', outcome: 'pass' });

		expect(undoEndedEffect).not.toHaveBeenCalled();
		expect(replaceCardEvent).toHaveBeenCalledWith(
			card,
			waitingEnd.id,
			expect.objectContaining({
				id: line.id,
				action: expect.objectContaining({ state: 'kept' }),
			}),
		);
	});
});
