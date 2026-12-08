import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { UNUSABLE_REASON, type UnusableReason } from '../../actorTransformation/unusableReason.js';
import {
	applyControlChoice,
	cantripsOf,
	choiceIsComplete,
	chosenAfter,
	chosenOptions,
	isOwnTurn,
	optionRows,
	reactionUsedThisRound,
	recordChoice,
	recordReaction,
	resetChosen,
	saveRowActor,
	usedThisRound,
	windowOptions,
} from '../demandControl.js';

const globals = globalThis as unknown as Record<string, any>;

const CONTROL_RULE = { type: 'optionWindow', optionSet: 'control', appliesTo: () => true };

function hero(state?: object, extra: object = {}) {
	let stored = state;
	return {
		uuid: 'Actor.mage',
		name: 'Mage',
		isOwner: true,
		rules: [CONTROL_RULE],
		items: [],
		getFlag: () => stored,
		setFlag: vi.fn(async (_scope: string, _key: string, value: object) => {
			stored = value;
		}),
		unsetFlag: vi.fn(async () => {
			stored = undefined;
		}),
		...extra,
	};
}

let savedChatMessage: unknown;

beforeEach(() => {
	savedChatMessage = globals.ChatMessage;
	globals.ChatMessage = {
		create: vi.fn(async () => null),
		getSpeaker: () => ({}),
		getWhisperRecipients: () => [{ id: 'gm' }],
	};
});

afterEach(() => {
	globals.ChatMessage = savedChatMessage;
	delete globals.fromUuidSync;
	delete globals.game.combat;
});

describe('the Control Table list', () => {
	it('dims what was chosen', () => {
		const rows = optionRows(hero({ chosen: ['no'] }));
		expect(rows.map((row) => row.chosen)).toEqual([false, false, true, false]);
		expect(rows[0].label).toBe('I INSIST');
	});

	it('reads the options through the option set of the rule, none with no rule', () => {
		expect(windowOptions(hero())).toEqual(['iInsist', 'elementalAffliction', 'no', 'loseControl']);
		expect(windowOptions(hero(undefined, { rules: [] }))).toEqual([]);
	});

	it('starts again when all options were chosen (H:957)', () => {
		const options = windowOptions(hero());
		expect(chosenAfter(['iInsist', 'no', 'loseControl'], 'elementalAffliction', options)).toEqual(
			[],
		);
		expect(chosenAfter(['iInsist'], 'no', options)).toEqual(['iInsist', 'no']);
	});

	it('keeps the choice on the actor', async () => {
		const actor = hero();
		await recordChoice(actor, 'no');
		expect(chosenOptions(actor)).toEqual(['no']);
	});

	it('resets at Initiative', async () => {
		const actor = hero({ chosen: ['no'] });
		await resetChosen(actor);
		expect(actor.unsetFlag).toHaveBeenCalled();
	});

	it('reports a second use in a round', async () => {
		globals.game.combat = { id: 'c', started: true, round: 2 };
		const actor = hero();
		expect(usedThisRound(actor)).toBe(false);
		await recordChoice(actor, 'no', true);
		expect(usedThisRound(actor)).toBe(true);
		globals.game.combat.round = 3;
		expect(usedThisRound(actor)).toBe(false);
	});

	it('does not count a use from a feature with no limit in a round', async () => {
		globals.game.combat = { id: 'c', started: true, round: 2 };
		const actor = hero();
		await recordChoice(actor, 'no');
		expect(usedThisRound(actor)).toBe(false);
	});
});

describe('the window', () => {
	it('lists the cantrips only', () => {
		const actor = hero(undefined, {
			items: [
				{ id: 'a', name: 'Ice Lance', type: 'spell', system: { tier: 0 } },
				{ id: 'b', name: 'Fireball', type: 'spell', system: { tier: 3 } },
				{ id: 'c', name: 'Sword', type: 'object', system: {} },
			],
		});
		expect(cantripsOf(actor)).toEqual([{ id: 'a', name: 'Ice Lance' }]);
	});

	it('leaves out an Unusable cantrip', () => {
		const heatLash = {
			id: 'b',
			name: 'Heat Lash',
			type: 'spell',
			system: { tier: 0 },
			unusable: UNUSABLE_REASON as UnusableReason | null,
		};
		const actor = hero(undefined, {
			items: [
				{ id: 'a', name: 'Ice Lance', type: 'spell', system: { tier: 0 }, unusable: null },
				heatLash,
			],
		});

		expect(cantripsOf(actor)).toEqual([{ id: 'a', name: 'Ice Lance' }]);

		heatLash.unusable = null;
		expect(cantripsOf(actor).map((each) => each.name)).toEqual(['Ice Lance', 'Heat Lash']);
	});

	it('needs what each option asks for', () => {
		expect(choiceIsComplete({ option: 'iInsist' })).toBe(false);
		expect(choiceIsComplete({ option: 'iInsist', cantripId: 'a' })).toBe(true);
		expect(choiceIsComplete({ option: 'elementalAffliction', creatureUuid: 'x' })).toBe(false);
		expect(
			choiceIsComplete({ option: 'elementalAffliction', creatureUuid: 'x', condition: 'slowed' }),
		).toBe(true);
		expect(choiceIsComplete({ option: 'no', creatureUuid: 'x' })).toBe(false);
		expect(choiceIsComplete({ option: 'no', creatureUuid: 'x', protectedUuid: 'y' })).toBe(true);
		expect(choiceIsComplete({ option: 'loseControl' })).toBe(true);
	});
});

describe('the options', () => {
	it('I INSIST casts free, with no disadvantage, and it cannot miss', async () => {
		const activate = vi.fn(async () => null);
		const actor = hero(undefined, {
			items: [{ id: 'a', name: 'Ice Lance', type: 'spell', system: { tier: 0 }, activate }],
		});

		await applyControlChoice(actor, { option: 'iInsist', cantripId: 'a' });

		expect(activate).toHaveBeenCalledWith(
			expect.objectContaining({
				ignoreDisadvantage: true,
				grantedCannotMiss: 'I INSIST',
			}),
		);
		expect(ChatMessage.create).not.toHaveBeenCalledWith(
			expect.objectContaining({ type: 'demandControl' }),
		);
	});
});

describe('NO', () => {
	const endOfHolderNextTurn = {
		kind: 'turn',
		boundary: 'end',
		clock: 'holder',
		span: 'nextTurn',
		value: null,
		units: null,
		who: null,
		event: null,
		effectName: '',
	};
	const createEffect = vi.fn();
	const query = vi.fn();
	let savedUsers: unknown;
	let savedActiveEffect: unknown;

	function creatures(ogreIsOwned: boolean) {
		const ogre = { uuid: 'x', name: 'Ogre', isOwner: ogreIsOwned, effects: [] };
		const dagr = { uuid: 'y', name: 'Dagr', isOwner: true, effects: [] };
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) => (uuid === 'x' ? ogre : dagr)),
		);
		return ogre;
	}

	beforeEach(() => {
		createEffect.mockReset().mockResolvedValue({ uuid: 'x.ActiveEffect.no' });
		query.mockReset().mockResolvedValue({ effectUuid: 'x.ActiveEffect.no', actorName: 'Ogre' });
		savedUsers = globals.game.users;
		globals.game.users = { activeGM: { query } };
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => ({ uuid })),
		);
		savedActiveEffect = globals.CONFIG.ActiveEffect;
		globals.CONFIG.ActiveEffect = { documentClass: { create: createEffect } };
	});

	afterEach(() => {
		globals.game.users = savedUsers;
		globals.CONFIG.ActiveEffect = savedActiveEffect;
		vi.unstubAllGlobals();
	});

	it('puts an effect on the chosen creature that names the protected one and ends after its next turn', async () => {
		const ogre = creatures(true);

		await applyControlChoice(hero(), { option: 'no', creatureUuid: 'x', protectedUuid: 'y' });

		expect(createEffect).toHaveBeenCalledWith(
			expect.objectContaining({
				name: 'NO: Cannot harm Dagr',
				origin: 'Actor.mage',
				system: expect.objectContaining({ lastsUntil: [endOfHolderNextTurn] }),
			}),
			expect.objectContaining({ parent: ogre }),
		);
		expect(query).not.toHaveBeenCalled();
	});

	it('posts a card that names both creatures', async () => {
		creatures(true);

		await applyControlChoice(hero(), { option: 'no', creatureUuid: 'x', protectedUuid: 'y' });

		expect(ChatMessage.create).toHaveBeenCalledWith(
			expect.objectContaining({
				type: 'demandControl',
				system: expect.objectContaining({
					text: 'Ogre cannot harm Dagr during its next turn.',
				}),
			}),
		);
	});

	it('asks the GM to write the effect on a creature the player does not own', async () => {
		creatures(false);

		await applyControlChoice(hero(), { option: 'no', creatureUuid: 'x', protectedUuid: 'y' });

		expect(createEffect).not.toHaveBeenCalled();
		expect(query).toHaveBeenCalledWith(
			`${SYSTEM_ID}.applyEffect`,
			expect.objectContaining({
				targetUuid: 'x',
				payload: expect.objectContaining({
					data: expect.objectContaining({
						name: 'NO: Cannot harm Dagr',
						system: { lastsUntil: [endOfHolderNextTurn] },
					}),
					sourceActorUuid: 'Actor.mage',
				}),
			}),
		);
	});

	it('still posts the card and counts as done when the GM cannot write the effect', async () => {
		creatures(false);
		query.mockRejectedValue(new Error('refused'));
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		const done = await applyControlChoice(hero(), {
			option: 'no',
			creatureUuid: 'x',
			protectedUuid: 'y',
		});

		expect(done).toBe(true);
		expect(error).toHaveBeenCalled();
		error.mockRestore();
		expect(ChatMessage.create).toHaveBeenCalledWith(
			expect.objectContaining({
				system: expect.objectContaining({ text: 'Ogre cannot harm Dagr during its next turn.' }),
			}),
		);
	});

	it('is not done without both creatures', async () => {
		creatures(true);

		expect(await applyControlChoice(hero(), { option: 'no', creatureUuid: 'x' })).toBe(false);
		expect(createEffect).not.toHaveBeenCalled();
		expect(ChatMessage.create).not.toHaveBeenCalled();
	});
});

describe('LOSE CONTROL and ELEMENTAL AFFLICTION', () => {
	it('LOSE CONTROL posts a card to the GM', async () => {
		await applyControlChoice(hero(), { option: 'loseControl' });

		expect(ChatMessage.create).toHaveBeenCalledWith(
			expect.objectContaining({
				type: 'demandControl',
				whisper: ['gm'],
				system: expect.objectContaining({ option: 'loseControl' }),
			}),
		);
	});

	it('ELEMENTAL AFFLICTION asks the GM for a creature the player does not own', async () => {
		const query = vi.fn(async () => true);
		const users = globals.game.users;
		globals.game.users = { activeGM: { query } };
		globals.fromUuidSync = vi.fn(() => ({ isOwner: false, name: 'Ogre' }));

		await applyControlChoice(hero(), {
			option: 'elementalAffliction',
			creatureUuid: 'x',
			condition: 'slowed',
		});

		globals.game.users = users;
		expect(query).toHaveBeenCalledWith(
			'nimble.demandControl',
			expect.objectContaining({ action: 'condition', creatureUuid: 'x', condition: 'slowed' }),
		);
		expect(ChatMessage.create).toHaveBeenCalledWith(
			expect.objectContaining({
				system: expect.objectContaining({ text: 'Ogre gains Slowed.' }),
			}),
		);
	});
});

describe('the row on a save card', () => {
	const owner = (cardRow: boolean, isOwner = true) => ({
		isOwner,
		rules: [{ type: 'optionWindow', cardRow, appliesTo: () => true }],
	});
	const card = (result: string, flags: Record<string, unknown> = { causedBy: 'Actor.mage' }) => ({
		flags: { nimble: flags },
		system: { reportedSaveResult: result },
	});

	it('shows to the owner of the creature when the target saved', () => {
		const actor = owner(true);
		globals.fromUuidSync = vi.fn(() => actor);
		expect(saveRowActor(card('succeeded'))).toBe(actor);
	});

	it('does not show on a failed save, to another user, after use, or with no such rule', () => {
		globals.fromUuidSync = vi.fn(() => owner(true));
		expect(saveRowActor(card('failed'))).toBeNull();
		expect(saveRowActor(card('succeeded', { causedBy: 'a', demandControlUsed: true }))).toBeNull();
		expect(saveRowActor(card('succeeded', {}))).toBeNull();
		globals.fromUuidSync = vi.fn(() => owner(true, false));
		expect(saveRowActor(card('succeeded'))).toBeNull();
		globals.fromUuidSync = vi.fn(() => owner(false));
		expect(saveRowActor(card('succeeded'))).toBeNull();
	});
});

describe('the Reaction of Supreme Control', () => {
	beforeEach(() => {
		globals.game.combat = { id: 'c', started: true, round: 2, combatant: { actor: { uuid: 'X' } } };
	});

	afterEach(() => {
		delete globals.game.combat;
	});

	it('counts once each round', async () => {
		const actor = hero();
		expect(reactionUsedThisRound(actor)).toBe(false);

		await recordReaction(actor);
		expect(reactionUsedThisRound(actor)).toBe(true);

		globals.game.combat.round = 3;
		expect(reactionUsedThisRound(actor)).toBe(false);
	});

	it('stays marked when the option is recorded after it', async () => {
		const actor = hero();
		await recordReaction(actor);
		await recordChoice(actor, 'no');

		expect(reactionUsedThisRound(actor)).toBe(true);
		expect(chosenOptions(actor)).toEqual(['no']);
	});

	it('knows the turn of the hero', () => {
		const actor = hero();
		expect(isOwnTurn(actor)).toBe(false);

		globals.game.combat.combatant = { actor: { uuid: 'Actor.mage' } };
		expect(isOwnTurn(actor)).toBe(true);
	});
});
