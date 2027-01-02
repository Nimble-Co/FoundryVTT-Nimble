import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { SYSTEM_ID, systemHookName } from '#system';

const {
	dropToZeroOnDeleteMock,
	dealTurnDamageMock,
	endEffectsAtMock,
	endEffectsMock,
	fireEventMock,
	fireItemUseEventsMock,
	requestSavesMock,
} = vi.hoisted(() => ({
	dropToZeroOnDeleteMock: vi.fn(async (..._args: unknown[]) => undefined),
	dealTurnDamageMock: vi.fn(async (..._args: unknown[]) => undefined),
	requestSavesMock: vi.fn(async (..._args: unknown[]) => undefined),
	endEffectsAtMock: vi.fn(async (..._args: unknown[]) => undefined),
	endEffectsMock: vi.fn(async (..._args: unknown[]) => undefined),
	fireEventMock: vi.fn((..._args: unknown[]) => undefined),
	fireItemUseEventsMock: vi.fn((..._args: unknown[]) => undefined),
}));

vi.mock('../../utils/lastsUntil/endEffects.js', () => ({ endEffects: endEffectsMock }));
vi.mock('../../utils/lastsUntil/endEffectsAt.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../utils/lastsUntil/endEffectsAt.js')>()),
	endEffectsAt: endEffectsAtMock,
}));
vi.mock('../../utils/lastsUntil/zeroHpAtEnd.js', () => ({
	dropToZeroOnDelete: dropToZeroOnDeleteMock,
}));
vi.mock('../../utils/damage/turnDamage.js', () => ({ dealTurnDamage: dealTurnDamageMock }));
vi.mock('../../utils/saveRequest/saveRequests.js', () => ({ requestSaves: requestSavesMock }));
vi.mock('../../utils/lastsUntil/lastsUntilEvents.js', () => ({
	eventHeading: (event: string, names: { name?: string | null }) => `${event}:${names.name}`,
	fireEvent: fireEventMock,
	fireItemUseEvents: fireItemUseEventsMock,
}));

type HookCallback = (...args: unknown[]) => unknown;

let hooks: Map<string, HookCallback[]>;
let user: { id: string; isGM: boolean; isActiveGM: boolean };

async function register() {
	hooks = new Map();
	(Hooks.on as unknown as ReturnType<typeof vi.fn>).mockImplementation(
		(event: string, callback: HookCallback) => {
			hooks.set(event, [...(hooks.get(event) ?? []), callback]);
			return 1;
		},
	);
	const { default: registerLastsUntilHooks } = await import('../lastsUntilHooks.js');
	registerLastsUntilHooks();
}

/** Calls every handler of the hook, as Foundry does. */
const hook =
	(name: string) =>
	(...args: unknown[]) => {
		const results = (hooks.get(name) ?? []).map((callback) => callback(...args));
		return results.length === 1 ? results[0] : undefined;
	};

function makeCombat(id = 'combat1') {
	const combatants: Record<string, unknown>[] = [];
	const combat = { id, round: 2, turn: 0, turns: combatants, combatants: { contents: combatants } };
	const add = (cid: string, name: string, type = 'npc') => {
		const combatant = { id: cid, name, type, combat, actor: { type }, flags: {} };
		combatants.push(combatant);
		return combatant;
	};
	return { combat, add };
}

beforeEach(async () => {
	vi.resetModules();
	vi.clearAllMocks();
	user = { id: 'gm', isGM: true, isActiveGM: true };
	(globalThis as unknown as { game: Record<string, unknown> }).game.user = user;
	await register();
});

describe('turn and round moments', () => {
	it('deals the damage of the turn after the Lasts Until ends of the same moment', async () => {
		const { add } = makeCombat();
		const goblin = add('cGoblin', 'Goblin');
		let endsDone: () => void = () => undefined;
		endEffectsAtMock.mockImplementationOnce(
			() => new Promise<undefined>((resolve) => (endsDone = () => resolve(undefined))),
		);

		hook('nimbleCombatTurnStart')(goblin, { round: 2 });
		await Promise.resolve();
		expect(dealTurnDamageMock).not.toHaveBeenCalled();

		endsDone();
		await vi.waitFor(() =>
			expect(dealTurnDamageMock).toHaveBeenCalledWith('turnStart', goblin, {
				key: 'combat1:2:cGoblin:turnStart',
				heading: { key: 'NIMBLE.lastsUntil.chat.heading.turnStart', data: { name: 'Goblin' } },
			}),
		);
	});

	it('a turn end checks the turn of that combatant, with the round of the turn', () => {
		const { combat, add } = makeCombat();
		const goblin = add('cGoblin', 'Goblin');

		hook('nimbleCombatTurnEnd')(goblin, { round: 1 });

		expect(endEffectsAtMock).toHaveBeenCalledWith(
			{
				type: 'turnEnd',
				combatId: 'combat1',
				seat: { combatantId: 'cGoblin', groupId: null, isHero: false },
				round: 1,
				turn: null,
			},
			{
				key: 'combat1:1:cGoblin:turnEnd',
				heading: { key: 'NIMBLE.lastsUntil.chat.heading.turnEnd', data: { name: 'Goblin' } },
			},
			combat,
		);
	});

	it('a turn end with no round reads it from the turn order', () => {
		const { add } = makeCombat();
		add('cTessa', 'Tessa', 'character');
		const goblin = add('cGoblin', 'Goblin');

		hook('nimbleCombatTurnEnd')(goblin);

		expect(endEffectsAtMock.mock.calls[0][0]).toMatchObject({ round: 1 });
	});

	it('a turn end ends the effects of that combatant that had an inactive round', () => {
		const { combat, add } = makeCombat();
		const goblin = add('cGoblin', 'Goblin');
		const idle = {
			active: true,
			start: { combat: 'combat1', round: 1 },
			lastsUntil: [{ kind: 'event', event: 'inactiveRound', who: 'holder' }],
			getFlag: () => undefined,
		};
		const plain = { active: true, start: { combat: 'combat1', round: 1 }, lastsUntil: [] };
		(goblin.actor as { effects?: unknown[] }).effects = [idle, plain];

		hook('nimbleCombatTurnEnd')(goblin, { round: 2 });

		// The same card as the other ends of that turn, with the reason on the line.
		expect(endEffectsMock).toHaveBeenCalledWith(
			[idle],
			{
				key: 'combat1:2:cGoblin:turnEnd',
				heading: { key: 'NIMBLE.lastsUntil.chat.heading.turnEnd', data: { name: 'Goblin' } },
				reason: 'inactiveRound:Goblin',
			},
			undefined,
		);
		expect(endEffectsAtMock.mock.calls[0][1]).toMatchObject({ key: 'combat1:2:cGoblin:turnEnd' });
		expect(endEffectsAtMock.mock.calls[0][2]).toBe(combat);
	});

	it('a turn start ends no effect for an inactive round', () => {
		const { add } = makeCombat();
		const goblin = add('cGoblin', 'Goblin');
		(goblin.actor as { effects?: unknown[] }).effects = [
			{
				active: true,
				start: { combat: 'combat1', round: 1 },
				lastsUntil: [{ kind: 'event', event: 'inactiveRound', who: 'holder' }],
				getFlag: () => undefined,
			},
		];

		hook('nimbleCombatTurnStart')(goblin, { round: 2 });

		expect(endEffectsMock).not.toHaveBeenCalled();
	});

	it('a turn start of a hero marks the seat as a hero', () => {
		const { add } = makeCombat();
		const tessa = add('cTessa', 'Tessa', 'character');

		hook('nimbleCombatTurnStart')(tessa, { round: 2 });

		expect(endEffectsAtMock.mock.calls[0][0]).toMatchObject({
			type: 'turnStart',
			seat: { isHero: true },
			round: 2,
		});
	});

	it('a turn end gives the place of the turn, for a solo monster with more than one', () => {
		const { add } = makeCombat();

		hook('nimbleCombatTurnEnd')(add('cDragon', 'Dragon'), { round: 1, turn: 2 });

		expect(endEffectsAtMock.mock.calls[0][0]).toMatchObject({ round: 1, turn: 2 });
	});

	it('a round start checks that round', () => {
		const { combat } = makeCombat();

		hook('nimbleCombatRoundStart')(combat, { round: 2 });

		expect(endEffectsAtMock.mock.calls[0][0]).toEqual({
			type: 'roundStart',
			combatId: 'combat1',
			round: 2,
		});
	});

	it('a round end checks that round', () => {
		const { combat } = makeCombat();

		hook('nimbleCombatRoundEnd')(combat, { round: 3 });

		expect(endEffectsAtMock).toHaveBeenCalledWith(
			{ type: 'roundEnd', combatId: 'combat1', round: 3 },
			{
				key: 'combat1:3::roundEnd',
				heading: { key: 'NIMBLE.lastsUntil.chat.heading.roundEnd', data: { round: 3 } },
			},
			combat,
		);
	});

	it('only the active GM checks them', () => {
		user.isActiveGM = false;
		const { combat, add } = makeCombat();

		hook('nimbleCombatTurnEnd')(add('cGoblin', 'Goblin'), { round: 1 });
		hook('nimbleCombatRoundStart')(combat, { round: 3 });

		expect(endEffectsAtMock).not.toHaveBeenCalled();
	});
});

describe('combat end', () => {
	it('ends once when the combat stops and is then deleted', () => {
		const { combat } = makeCombat();

		hook('updateCombat')(combat, { started: false });
		hook('deleteCombat')(combat);

		expect(endEffectsAtMock).toHaveBeenCalledTimes(1);
		expect(endEffectsAtMock.mock.calls[0][0]).toEqual({
			type: 'combatEnd',
			combatId: 'combat1',
			started: true,
		});
		expect(endEffectsAtMock.mock.calls[0][1]).toMatchObject({
			key: expect.stringMatching(/^combatEnd:combat1:/),
		});
	});

	it('checks core durations as combat starts, and a restarted combat can end again', () => {
		const { combat } = makeCombat('combat3');

		hook('updateCombat')(combat, { started: false });
		hook('updateCombat')(combat, { started: true });
		hook('updateCombat')(combat, { started: false });

		expect(endEffectsAtMock.mock.calls.map(([check]) => (check as { type: string }).type)).toEqual([
			'combatEnd',
			'combatStart',
			'combatEnd',
		]);
	});

	it('gives each start and each end of a restarted combat its own card', () => {
		const { combat } = makeCombat('combat4');

		hook('updateCombat')(combat, { started: true });
		hook('updateCombat')(combat, { started: false });
		hook('updateCombat')(combat, { started: true });
		hook('updateCombat')(combat, { started: false });

		const keysOf = (type: string) =>
			endEffectsAtMock.mock.calls
				.filter(([check]) => (check as { type: string }).type === type)
				.map(([, moment]) => (moment as { key: string }).key);
		const starts = keysOf('combatStart');
		const ends = keysOf('combatEnd');
		expect(starts).toHaveLength(2);
		expect(ends).toHaveLength(2);
		expect(starts[0]).not.toBe(starts[1]);
		expect(ends[0]).not.toBe(ends[1]);
	});

	it('tells the moments when a deleted combat never started', () => {
		const { combat } = makeCombat('combat5');
		combat.round = 0;

		hook('deleteCombat')(combat);

		expect(endEffectsAtMock.mock.calls[0][0]).toEqual({
			type: 'combatEnd',
			combatId: 'combat5',
			started: false,
		});
	});

	it('ends when a running combat is deleted', () => {
		const { combat } = makeCombat('combat2');

		hook('deleteCombat')(combat);

		expect(endEffectsAtMock).toHaveBeenCalledTimes(1);
	});
});

describe('world time', () => {
	it('checks time moments when time moves on, not back', () => {
		hook('updateWorldTime')(600, 60);
		hook('updateWorldTime')(540, -60);

		expect(endEffectsAtMock).toHaveBeenCalledTimes(1);
		expect(endEffectsAtMock.mock.calls[0][0]).toEqual({ type: 'worldTime', worldTime: 600 });
		expect(endEffectsAtMock.mock.calls[0][1]).toMatchObject({ key: 'time:600' });
	});
});

describe('events', () => {
	const actorAt = (hp: number, wounds?: { value: number; max: number }) => ({
		name: 'Goblin',
		type: 'npc',
		system: { attributes: { hp: { value: hp, max: 10 }, ...(wounds ? { wounds } : {}) } },
	});

	const utils = foundry.utils as unknown as Record<string, unknown>;
	let hadHasProperty: unknown;

	beforeEach(() => {
		hadHasProperty = utils.hasProperty;
		utils.hasProperty ??= (object: object, path: string) =>
			foundry.utils.getProperty(object, path) !== undefined;
	});

	let speakerSpy: { mockRestore(): void } | null = null;

	/** ChatMessage.getSpeakerActor gives `actor`; afterEach restores it. */
	function speakerActorIs(actor: unknown) {
		speakerSpy = vi.spyOn(ChatMessage, 'getSpeakerActor').mockReturnValue(actor as never);
	}

	afterEach(() => {
		utils.hasProperty = hadHasProperty;
		speakerSpy?.mockRestore();
		speakerSpy = null;
	});

	it('dropping to 0 HP with no wound track is 0 HP and death', () => {
		const actor = actorAt(0);

		hook('updateActor')(actor, { system: { attributes: { hp: { value: 0 } } } }, {});

		expect(fireEventMock.mock.calls.map(([event]) => event)).toEqual(['zeroHp', 'die']);
	});

	it('dropping to 0 HP with wounds left is 0 HP, not death', () => {
		const actor = actorAt(0, { value: 1, max: 6 });

		hook('updateActor')(actor, { system: { attributes: { hp: { value: 0 } } } }, {});

		expect(fireEventMock.mock.calls.map(([event]) => event)).toEqual(['zeroHp']);
	});

	it('a creature with no HP is not dead', () => {
		const actor = { name: 'Statue', type: 'npc', system: { attributes: {} } };

		hook('updateActor')(actor, { system: { attributes: { wounds: { value: 1 } } } }, {});

		expect(fireEventMock).not.toHaveBeenCalledWith('die', actor);
	});

	it('HP that a change by hand lowers is no damage taken', () => {
		const actor = actorAt(4);
		const options = { nimble: { previousHp: { value: 9, max: 10, temp: 0 } } };

		hook('updateActor')(actor, { system: { attributes: { hp: { value: 4 } } } }, options);

		expect(fireEventMock.mock.calls.some(([event]) => event === 'takeDamage')).toBe(false);
	});

	it('HP that goes up is a heal', () => {
		const actor = actorAt(9);
		const options = { nimble: { previousHp: { value: 4, max: 10, temp: 0 } } };

		hook('updateActor')(actor, { system: { attributes: { hp: { value: 9 } } } }, options);

		expect(fireEventMock).toHaveBeenCalledWith('healed', actor);
	});

	it('HP that an Undo of damage gives back is no heal, so "until healed" stays', () => {
		const actor = actorAt(9);
		const options = {
			nimble: { previousHp: { value: 4, max: 10, temp: 0 }, undoesDamage: true },
		};

		hook('updateActor')(actor, { system: { attributes: { hp: { value: 9 } } } }, options);

		expect(fireEventMock).not.toHaveBeenCalledWith('healed', actor);
	});

	describe('the temp HP link', () => {
		const linked = (temp: number) => {
			const frost = {
				id: 'frost',
				name: 'Frost Shield',
				system: { tempHp: 10 },
				update: vi.fn(async () => undefined),
			};
			const actor = {
				name: 'Tessa',
				system: { attributes: { hp: { value: 10, max: 10, temp } } },
				effects: [frost],
			};
			return { actor, frost };
		};
		const tempTo = (temp: number) => ({ system: { attributes: { hp: { temp } } } });

		it('ends on the active GM when the temp HP reach 0', async () => {
			const { actor, frost } = linked(0);

			hook('updateActor')(actor, tempTo(0), {});
			await vi.waitFor(() => expect(frost.update).toHaveBeenCalled());

			expect(frost.update).toHaveBeenCalledWith({ 'system.tempHp': null });
		});

		it('is the moment "until its temp HP are gone" of that effect', async () => {
			const { actor } = linked(0);

			hook('updateActor')(actor, tempTo(0), {});

			await vi.waitFor(() =>
				expect(fireEventMock).toHaveBeenCalledWith('tempHpGone', actor, {
					effectIds: ['frost'],
					effect: 'Frost Shield',
				}),
			);
		});

		it('stays, with its effect, when an Undo of damage gives back temp HP', async () => {
			const { actor, frost } = linked(10);
			const options = {
				nimble: { previousHp: { value: 10, max: 10, temp: 4 }, undoesDamage: true },
			};

			hook('updateActor')(actor, tempTo(10), options);
			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(frost.update).not.toHaveBeenCalled();
			expect(fireEventMock).not.toHaveBeenCalledWith(
				'tempHpGone',
				expect.anything(),
				expect.anything(),
			);
		});

		it('is left to the active GM on other clients', async () => {
			user.isActiveGM = false;
			const { actor, frost } = linked(0);

			hook('updateActor')(actor, tempTo(0), {});
			await Promise.resolve();

			expect(frost.update).not.toHaveBeenCalled();
		});
	});

	it.each(['field', 'safe'])('reports a %s rest to configured endings', (restType) => {
		const actor = { name: 'Tessa' };
		hook(systemHookName('rest'))({ actor, restType });
		expect(fireEventMock).toHaveBeenCalledWith('rest', actor, { restType });
	});

	it('the events every client sees are checked only on the active GM', () => {
		user.isActiveGM = false;

		hook('updateToken')({ actor: {} }, { x: 1 });
		hook('deleteActiveEffect')({
			parent: Object.create(Actor.prototype),
			name: 'Rage',
			statuses: new Set(),
		});

		expect(fireEventMock).not.toHaveBeenCalled();
	});

	it('a condition that a new application replaces does not end', () => {
		const effect = { parent: Object.create(Actor.prototype), name: 'Taunted', statuses: new Set() };

		hook('deleteActiveEffect')(effect, { nimbleConditionReplaced: true });

		expect(fireEventMock).not.toHaveBeenCalled();
	});

	it('a Concentration that a new one replaces ends its activity', () => {
		const holder = Object.create(Actor.prototype);
		const effect = { parent: holder, name: 'Concentrating', statuses: new Set(['concentration']) };

		hook('deleteActiveEffect')(effect, { nimbleConditionReplaced: true });

		expect(fireEventMock).toHaveBeenCalledWith('loseConcentration', holder);
	});

	it('a gain of Incapacitated is not a gain of Stunned, Paralyzed or Unconscious', () => {
		const holder = Object.create(Actor.prototype);
		const effect = {
			parent: holder,
			name: 'Frozen',
			active: true,
			statuses: new Set(['incapacitated']),
		};

		hook('createActiveEffect')(effect);

		expect(fireEventMock).toHaveBeenCalledWith(
			'gain',
			holder,
			expect.objectContaining({ statuses: ['incapacitated'] }),
			null,
		);
	});

	it('a gain of Stunned is a gain of Incapacitated, so it ends a Concentrating that waits for one', () => {
		const holder = Object.create(Actor.prototype);
		const effect = {
			parent: holder,
			name: 'Stunned',
			active: true,
			statuses: new Set(['stunned']),
		};

		hook('createActiveEffect')(effect);

		const named = fireEventMock.mock.calls.find(([event]) => event === 'gain')?.[2] as {
			statuses: string[];
		};
		expect(named.statuses).toContain('incapacitated');
	});

	it('a gain of Stunned is a gain of Incapacitated alone, with no gain of Unconscious', () => {
		const holder = Object.create(Actor.prototype);
		const effect = {
			parent: holder,
			name: 'Stunned',
			active: true,
			statuses: new Set(['stunned']),
		};

		hook('createActiveEffect')(effect);

		const named = fireEventMock.mock.calls.find(([event]) => event === 'gain')?.[2] as {
			statuses: string[];
		};
		expect(named.statuses).toEqual(['stunned', 'incapacitated']);
	});

	it('a dormant condition is no gain: Stunned on a creature immune to it ends no Concentration', () => {
		const holder = Object.create(Actor.prototype);
		holder.system = { dormantImmunities: new Set(['stunned', 'incapacitated']) };
		const stunned = {
			parent: holder,
			name: 'Stunned',
			active: true,
			statuses: new Set(['stunned']),
		};
		const plain = {
			parent: holder,
			name: 'Incapacitated',
			active: true,
			statuses: new Set(['incapacitated']),
		};

		hook('createActiveEffect')(stunned);
		hook('createActiveEffect')(plain);

		const gains = fireEventMock.mock.calls.filter(([event]) => event === 'gain');
		expect(gains.map(([, , named]) => named)).toEqual([
			expect.objectContaining({ effectName: '', statuses: [] }),
			expect.objectContaining({ effectName: '', statuses: [] }),
		]);
	});

	it('a new effect is a gain of its name and its statuses, with what they count as', () => {
		const nimble = CONFIG.NIMBLE as { conditionCountsAs?: unknown };
		const countsAs = nimble.conditionCountsAs;
		onTestFinished(() => {
			nimble.conditionCountsAs = countsAs;
		});
		nimble.conditionCountsAs = { stunned: ['incapacitated'] };
		const holder = Object.create(Actor.prototype);
		const effect = {
			parent: holder,
			name: 'Stunned',
			active: true,
			statuses: new Set(['stunned']),
		};

		hook('createActiveEffect')(effect);

		expect(fireEventMock).toHaveBeenCalledWith(
			'gain',
			holder,
			{
				effectName: 'Stunned',
				statuses: ['stunned', 'incapacitated'],
				gained: effect,
				effect: 'Stunned',
			},
			null,
		);
	});

	it('a new effect is an apply by the creature it came from, on the card of the use', () => {
		const holder = Object.create(Actor.prototype);
		const caster = Object.create(Actor.prototype);
		const saved = (globalThis as { fromUuidSync?: unknown }).fromUuidSync;
		(globalThis as { fromUuidSync?: unknown }).fromUuidSync = vi.fn(() => caster);
		const effect = {
			parent: holder,
			name: 'Dimmed',
			origin: 'Actor.caster',
			active: true,
			statuses: new Set<string>(),
		};

		const card = { id: 'card1' };
		const messages = (game as { messages?: unknown }).messages;
		(game as { messages?: unknown }).messages = {
			get: (id: string) => (id === 'card1' ? card : null),
		};
		hook('createActiveEffect')(effect, { [SYSTEM_ID]: { effectCardId: 'card1' } });
		(globalThis as { fromUuidSync?: unknown }).fromUuidSync = saved;
		(game as { messages?: unknown }).messages = messages;

		const named = { effectName: 'Dimmed', statuses: [], gained: effect, effect: 'Dimmed' };
		expect(fireEventMock).toHaveBeenCalledWith('applyEffect', caster, named, card);
		expect(fireEventMock).toHaveBeenCalledWith('gain', holder, named, card);
	});

	it('a stack is a new gain of the effect, on the card of the use; another update is none', () => {
		const holder = Object.create(Actor.prototype);
		const effect = { parent: holder, name: 'Dazed', active: true, statuses: new Set(['dazed']) };
		const card = { id: 'card1' };
		const messages = (game as { messages?: unknown }).messages;
		(game as { messages?: unknown }).messages = {
			get: (id: string) => (id === 'card1' ? card : null),
		};

		hook('updateActiveEffect')(
			effect,
			{},
			{ nimbleEffectStacked: true, [SYSTEM_ID]: { effectCardId: 'card1' } },
		);
		hook('updateActiveEffect')(effect, {}, {});
		(game as { messages?: unknown }).messages = messages;

		expect(fireEventMock).toHaveBeenCalledTimes(2);
		expect(fireEventMock).toHaveBeenCalledWith(
			'gain',
			holder,
			expect.objectContaining({ effectName: 'Dazed', gained: effect }),
			card,
		);
	});

	it('a copy that is put back or replaced is no new gain', () => {
		const holder = Object.create(Actor.prototype);
		const effect = { parent: holder, name: 'Prone', active: true, statuses: new Set(['prone']) };

		hook('createActiveEffect')(effect, { nimbleEffectRecreated: true });

		expect(fireEventMock).not.toHaveBeenCalled();
	});

	it('a move of the token is a move of its actor', () => {
		const actor = { name: 'Goblin' };

		hook('updateToken')({ actor }, { x: 100 });
		hook('updateToken')({ actor }, { hidden: true });

		expect(fireEventMock).toHaveBeenCalledTimes(1);
		expect(fireEventMock).toHaveBeenCalledWith('move', actor);
	});

	it('a size change of a Form is not a move', () => {
		hook('updateToken')(
			{ actor: { name: 'Tessa' } },
			{ x: 25, y: 25 },
			{ nimbleActorTransformSize: true },
		);

		expect(fireEventMock).not.toHaveBeenCalled();
	});

	it('an effect that ends on an actor is an event, and Concentrating going away is another', () => {
		const holder = Object.create(Actor.prototype);
		const effect = { parent: holder, name: 'Rage', statuses: new Set(['concentration']) };

		hook('deleteActiveEffect')(effect);

		expect(fireEventMock).toHaveBeenCalledWith('effectEnds', holder, {
			effectName: 'Rage',
			effect: 'Rage',
		});
		expect(fireEventMock).toHaveBeenCalledWith('loseConcentration', holder);
	});

	it('an effect that ends drops its holder to 0 HP when a rule of it says so', () => {
		const holder = Object.assign(Object.create(Actor.prototype), { name: 'Tessa' });
		const effect = { parent: holder, name: 'Dragonform', statuses: new Set() };
		const options = { nimbleConditionReplaced: true };

		hook('deleteActiveEffect')(effect, options);

		expect(dropToZeroOnDeleteMock).toHaveBeenCalledWith(effect, options, 'effectEnds:Tessa');
	});

	it('an effect that ends drops nothing on a client that is not the active GM', () => {
		user.isActiveGM = false;
		const holder = Object.assign(Object.create(Actor.prototype), { name: 'Tessa' });

		hook('deleteActiveEffect')({ parent: holder, name: 'Dragonform', statuses: new Set() }, {});

		expect(dropToZeroOnDeleteMock).not.toHaveBeenCalled();
	});

	it('the user who deletes an effect takes back the temp HP that it gave', () => {
		const holder = Object.assign(Object.create(Actor.prototype), {
			system: { attributes: { hp: { temp: 9 } } },
			update: vi.fn(async () => undefined),
		});
		const effect = {
			id: 'frost',
			parent: holder,
			name: 'Frost Shield',
			statuses: new Set(),
			system: { tempHp: 6 },
		};

		hook('deleteActiveEffect')(effect, {}, game.user?.id);
		hook('deleteActiveEffect')(effect, {}, 'someone else');
		hook('deleteActiveEffect')(effect, { nimbleConditionReplaced: true }, game.user?.id);
		hook('deleteActiveEffect')(effect, { nimbleTempHpKept: 'frost' }, game.user?.id);

		expect(holder.update, 'a replaced copy or kept temp HP stay').toHaveBeenCalledTimes(1);
		hook('deleteActiveEffect')(effect, { nimbleTempHpKept: 'form' }, game.user?.id);
		expect(holder.update, 'only the kept effect keeps them').toHaveBeenCalledTimes(2);
		expect(holder.update).toHaveBeenCalledWith({ 'system.attributes.hp.temp': 3 });
	});

	it('an item use hands the targets to the item use events', () => {
		const item = { actor: {} };
		const target = { name: 'Ogre' };

		hook(systemHookName('useItem'))(item, null, { targets: [{ actor: target }, null] });

		expect(fireItemUseEventsMock).toHaveBeenCalledWith(item, [target], null, undefined);
	});

	it('a free use from the start of a Form hands on the Form that it spares', () => {
		const item = { actor: { name: 'Tessa' } };
		const card = { id: 'card1' };

		hook(systemHookName('useItem'))(item, card, {
			targets: [],
			free: { of: ['action'], reason: { key: 'x' }, sparesForm: 'owl-form' },
		});

		expect(fireItemUseEventsMock).toHaveBeenCalledWith(item, [], card, 'owl-form');
	});

	it('an item use hands its card to the item use events, as the host of the lines', () => {
		const item = { actor: { name: 'Tessa' } };
		const card = { id: 'card1' };

		hook(systemHookName('useItem'))(item, card, { targets: [] });

		expect(fireItemUseEventsMock).toHaveBeenCalledWith(item, [], card, undefined);
	});

	it('an item use with no card hands on where its lines went, so its ends go there too', () => {
		const item = { actor: { name: 'Tessa' } };
		const eventHost = {
			moment: { key: 'once:abc', heading: { key: 'NIMBLE.chat.events.useHeading' } },
			whisper: [],
		};

		hook(systemHookName('useItem'))(item, null, { targets: [], eventHost });

		expect(fireItemUseEventsMock).toHaveBeenCalledWith(item, [], eventHost, undefined);
	});

	it('damage on a miss is damage taken, but not the next damage of the attacker', () => {
		const target = { name: 'Ogre' };
		const card = { id: 'card1', speaker: { actor: 'tessa' } };
		speakerActorIs({ name: 'Tessa' });

		hook(systemHookName('damageApplied'))({
			targetActor: target,
			card,
			isMiss: true,
			damageTypes: ['slashing'],
		});

		expect(fireEventMock.mock.calls).toEqual([
			['takeDamage', target, { damageTypes: ['slashing'] }, card],
		]);
		expect(requestSavesMock.mock.calls).toEqual([[card, target, 'takeDamage']]);
	});

	it('damage is damage taken by the target', () => {
		const target = { name: 'Ogre' };

		hook(systemHookName('damageApplied'))({
			targetActor: target,
			sourceActor: null,
			damageTypes: ['fire'],
		});

		expect(fireEventMock).toHaveBeenCalledWith(
			'takeDamage',
			target,
			{ damageTypes: ['fire'] },
			null,
		);
	});

	it('a crit asks the saves of a crit and of damage on the card; a plain hit only of damage', () => {
		const target = { name: 'Tessa' };
		const card = { id: 'card1' };

		hook(systemHookName('damageApplied'))({ targetActor: target, card, isCritical: true });
		expect(requestSavesMock.mock.calls).toEqual([
			[card, target, 'critReceived'],
			[card, target, 'takeDamage'],
		]);

		requestSavesMock.mockClear();
		hook(systemHookName('damageApplied'))({ targetActor: target, card });
		expect(requestSavesMock.mock.calls).toEqual([[card, target, 'takeDamage']]);
	});

	it('damage applied from a card has that card as the host of both events', () => {
		const target = { name: 'Ogre' };
		const sourceActor = { name: 'Tessa' };
		const card = { id: 'card1' };

		hook(systemHookName('damageApplied'))({ targetActor: target, sourceActor, card });

		expect(fireEventMock.mock.calls).toEqual([
			['takeDamage', target, { damageTypes: [] }, card],
			['nextDamage', sourceActor, {}, card],
		]);
	});

	it('damage is the next damage of the speaker actor of the card', () => {
		const speakerActor = { name: 'Tessa' };
		const sourceActor = { name: 'Other' };
		const speaker = { actor: 'tessa' };
		speakerActorIs(speakerActor);

		const card = { speaker };
		hook(systemHookName('damageApplied'))({ targetActor: { name: 'Ogre' }, sourceActor, card });

		expect(fireEventMock).toHaveBeenCalledWith('nextDamage', speakerActor, {}, card);
	});

	it('damage is the next damage of the source actor when the card has no speaker actor', () => {
		const sourceActor = { name: 'Tessa' };
		speakerActorIs(null);

		const card = { speaker: { actor: 'gone' } };
		hook(systemHookName('damageApplied'))({ targetActor: { name: 'Ogre' }, sourceActor, card });

		expect(fireEventMock).toHaveBeenCalledWith('nextDamage', sourceActor, {}, card);
	});

	it('damage with no card is the next damage of the source actor', () => {
		const sourceActor = { name: 'Tessa' };

		hook(systemHookName('damageApplied'))({ targetActor: { name: 'Ogre' }, sourceActor });

		expect(fireEventMock).toHaveBeenCalledWith('nextDamage', sourceActor, {}, null);
	});

	it('damage that the user deals to itself counts as taking damage, but not as its next damage', () => {
		const user = { name: 'Tessa' };
		speakerActorIs(user);
		const card = { id: 'card1', speaker: { actor: 'tessa' } };

		hook(systemHookName('damageApplied'))({
			targetActor: user,
			sourceActor: null,
			card,
			damageTypes: ['lightning'],
			selfInflicted: true,
		});

		expect(fireEventMock.mock.calls).toEqual([
			['takeDamage', user, { damageTypes: ['lightning'] }, card],
		]);
		expect(requestSavesMock).toHaveBeenCalledWith(card, user, 'takeDamage');
	});

	it('damage on a miss is not the next damage', () => {
		hook(systemHookName('damageApplied'))({
			targetActor: { name: 'Ogre' },
			sourceActor: { name: 'Tessa' },
			isMiss: true,
		});

		expect(fireEventMock.mock.calls.map(([event]) => event)).not.toContain('nextDamage');
	});

	it.each(['savingThrow', 'abilityCheck', 'skillCheck'])(
		'a %s card of this user is the next roll of its speaker actor',
		(type) => {
			const actor = { name: 'Tessa' };
			Object.assign(user, { id: 'me' });
			speakerActorIs(actor);

			const card = { id: 'roll1', type, speaker: { actor: 'tessa' } };
			hook('createChatMessage')(card, {}, 'me');

			expect(fireEventMock).toHaveBeenCalledWith('nextRoll', actor, {}, card);
		},
	);

	it('a save card of another user is not the next roll here', () => {
		Object.assign(user, { id: 'me' });
		speakerActorIs({ name: 'Tessa' });

		hook('createChatMessage')({ type: 'savingThrow', speaker: { actor: 'tessa' } }, {}, 'other');

		expect(fireEventMock).not.toHaveBeenCalled();
	});

	it('a card of another type is not the next roll', () => {
		Object.assign(user, { id: 'me' });
		speakerActorIs({ name: 'Tessa' });

		hook('createChatMessage')({ type: 'feature', speaker: { actor: 'tessa' } }, {}, 'me');

		expect(fireEventMock).not.toHaveBeenCalled();
	});

	it('a charge pool that goes up is a charge gained', () => {
		const actor = { name: 'Hunter' };

		hook(systemHookName('chargePool.changed'))({ actor, previousValue: 0, newValue: 1 });
		hook(systemHookName('chargePool.changed'))({ actor, previousValue: 1, newValue: 0 });

		expect(fireEventMock).toHaveBeenCalledTimes(1);
		expect(fireEventMock).toHaveBeenCalledWith('chargeGained', actor);
	});
});
