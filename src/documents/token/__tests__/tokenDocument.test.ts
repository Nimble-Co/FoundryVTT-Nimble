import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	AFTER_RULES_PHASE,
	MULTIPLY_DOWN_CHANGE,
	registerMultiplyDownChange,
} from '#documents/activeEffect/multiplyDownChange.js';
import { systemHookName } from '#system';
import {
	type StandInCreature,
	standInCreature,
	standInOwl,
} from '../../../../tests/fixtures/actorTransformation.js';
import { CoreHooks } from '../../../../tests/fixtures/coreHooks.js';
import { changeSource, placeOf, standInScene } from '../../../../tests/fixtures/standInScene.js';
import { registerActorTransformationHooks } from '../../../hooks/actorTransformationHooks.js';
import { AUTOMATION_SETTING_KEYS } from '../../../settings/automationSettings.js';
import { endActorTransformation } from '../../../utils/actorTransformation/endActorTransformation.js';
import { startActorTransformation } from '../../../utils/actorTransformation/startActorTransformation.js';
import { NimbleTokenDocument } from '../tokenDocument.js';
import { NimbleTokenLayer } from '../tokenLayer.js';

function tokenWithActorType(type: string | null | undefined): TokenDocument {
	return {
		actor: type ? ({ type } as Actor.Implementation) : undefined,
	} as TokenDocument;
}

describe('NimbleTokenDocument.getCombatantType', () => {
	it('returns npc for minion actors because combatant schema does not allow minion type', () => {
		expect(NimbleTokenDocument.getCombatantType(tokenWithActorType('minion'))).toBe('npc');
	});

	it('returns character for character actors', () => {
		expect(NimbleTokenDocument.getCombatantType(tokenWithActorType('character'))).toBe('character');
	});

	it('returns soloMonster for solo monster actors', () => {
		expect(NimbleTokenDocument.getCombatantType(tokenWithActorType('soloMonster'))).toBe(
			'soloMonster',
		);
	});

	it('returns npc by default', () => {
		expect(NimbleTokenDocument.getCombatantType(tokenWithActorType('npc'))).toBe('npc');
		expect(NimbleTokenDocument.getCombatantType(tokenWithActorType(undefined))).toBe('npc');
	});
});

describe('NimbleTokenDocument._shouldRecordMovementHistory', () => {
	type Globals = { game: { combats?: unknown; settings?: unknown } };
	const globals = globalThis as unknown as Globals;
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_shouldRecordMovementHistory?: () => boolean;
	};
	const original = { combats: globals.game.combats, settings: globals.game.settings };
	const coreRecords = vi.fn(() => false);

	function setMovementTracking(enabled: boolean) {
		globals.game.settings = {
			get: (_namespace: string, key: string) =>
				key === AUTOMATION_SETTING_KEYS.movementTracking ? enabled : undefined,
		};
	}

	function combatHolding(tokenId: string, sceneId: string, started = true) {
		return { started, combatants: [{ tokenId, sceneId }] };
	}

	function shouldRecord(): boolean {
		const token = new NimbleTokenDocument({
			id: 't1',
			parent: { id: 's1' },
		} as never) as unknown as {
			_shouldRecordMovementHistory(): boolean;
		};
		return token._shouldRecordMovementHistory();
	}

	beforeEach(() => {
		base._shouldRecordMovementHistory = coreRecords;
	});

	afterEach(() => {
		delete base._shouldRecordMovementHistory;
		globals.game.combats = original.combats;
		globals.game.settings = original.settings;
	});

	it('records in a started combat the client is not viewing', () => {
		setMovementTracking(true);
		globals.game.combats = [combatHolding('other', 's1'), combatHolding('t1', 's1')];
		expect(shouldRecord()).toBe(true);
		expect(coreRecords).not.toHaveBeenCalled();
	});

	it('does not record when no started combat holds the token on its scene', () => {
		setMovementTracking(true);
		globals.game.combats = [combatHolding('t1', 's1', false), combatHolding('t1', 's2')];
		expect(shouldRecord()).toBe(false);
	});

	it('leaves the decision to core while Movement Tracking is off', () => {
		setMovementTracking(false);
		globals.game.combats = [combatHolding('t1', 's1')];
		expect(shouldRecord()).toBe(false);
		expect(coreRecords).toHaveBeenCalledOnce();
	});
});

describe('NimbleTokenDocument movementFinished report', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_onUpdateMovement?: () => void;
		_onMovementStopped?: () => void;
	};
	const baseGame = game;
	const callAll = vi.fn();
	let tracking: boolean;

	type Waypoint = { x: number; y: number; action: string; movementId: string };
	type Movement = ReturnType<typeof movement>;
	type MovingToken = {
		_onUpdateMovement(movement: Movement, operation: object, user: object): void;
		_onMovementStopped(): void;
	};

	const waypoint = (x: number, movementId: string): Waypoint => ({
		x: x * 100,
		y: 0,
		action: 'walk',
		movementId,
	});

	function movement(id: string, state: string, chain: string[] = []) {
		return {
			id,
			chain,
			state,
			constrained: false,
			user: { id: 'u1' },
			passed: { waypoints: [waypoint(3, id)] },
			history: {
				recorded: { waypoints: [] },
				unrecorded: { waypoints: [waypoint(0, chain[0] ?? id)] },
			},
		};
	}

	/** A token whose current Movement is whatever the test last moved it to. */
	function tokenMoving(first: Movement) {
		let current = first;
		const token = new NimbleTokenDocument({
			id: 't1',
			actor: null,
			movementHistory: [],
			parent: { id: 's1', grid: { isGridless: false, distance: 1 } },
			measureMovementPath: (waypoints: Waypoint[]) => ({
				segments: waypoints.slice(1).map((to, index) => ({
					distance: Math.abs(to.x - waypoints[index].x) / 100,
				})),
			}),
			getCompleteMovementPath: (waypoints: Waypoint[]) => waypoints.map(({ x, y }) => ({ x, y })),
		} as never) as unknown as MovingToken;
		Object.defineProperty(token, 'movement', { get: () => current });
		return {
			token,
			moveTo(next: Movement) {
				current = next;
			},
		};
	}

	const reports = () =>
		callAll.mock.calls
			.filter(([hook]) => hook === systemHookName('movementFinished'))
			.map(([, record]) => record as { movementId: string; spaces: number; stopped: boolean });

	beforeEach(() => {
		tracking = true;
		callAll.mockClear();
		base._onUpdateMovement = () => {};
		base._onMovementStopped = () => {};
		vi.stubGlobal('Hooks', { ...(globalThis as { Hooks?: object }).Hooks, callAll });
		vi.stubGlobal('game', {
			...baseGame,
			combats: [],
			settings: {
				get: (_namespace: string, key: string) =>
					key === AUTOMATION_SETTING_KEYS.movementTracking ? tracking : undefined,
			},
		});
	});

	afterEach(() => {
		delete base._onUpdateMovement;
		delete base._onMovementStopped;
		vi.unstubAllGlobals();
	});

	it('reports a completed Movement once, however many callbacks follow', () => {
		const completed = movement('m1', 'completed');
		const { token } = tokenMoving(completed);
		token._onUpdateMovement(completed, {}, {});
		token._onUpdateMovement(completed, {}, {});
		token._onMovementStopped();
		expect(reports()).toEqual([expect.objectContaining({ movementId: 'm1', spaces: 3 })]);
	});

	it('says nothing of a size change of a Form', () => {
		vi.stubGlobal('canvas', { scene: null });
		const resize = movement('m1', 'completed');
		tokenMoving(resize).token._onUpdateMovement(resize, { nimbleActorTransformSize: true }, {});
		expect(reports()).toEqual([]);
	});

	it('reports a Movement that was stopped', () => {
		const { token } = tokenMoving(movement('m1', 'stopped'));
		token._onMovementStopped();
		expect(reports()).toEqual([expect.objectContaining({ movementId: 'm1', stopped: true })]);
	});

	it('says nothing while the Movement is planned, pending or paused', () => {
		for (const state of ['planned', 'pending', 'paused']) {
			const current = movement('m1', state);
			tokenMoving(current).token._onUpdateMovement(current, {}, {});
		}
		expect(reports()).toEqual([]);
	});

	it('reports a paused Movement once its continuation finishes, under the first id', () => {
		const paused = movement('m1', 'paused');
		const { token, moveTo } = tokenMoving(paused);
		token._onUpdateMovement(paused, {}, {});
		const continued = movement('m2', 'completed', ['m1']);
		moveTo(continued);
		token._onUpdateMovement(continued, {}, {});
		expect(reports()).toEqual([expect.objectContaining({ movementId: 'm1' })]);
	});

	it('reports a stopped Movement once, even if a continuation of it arrives after the stop', () => {
		// Core can still apply a continuation that was in flight when the Movement stopped.
		const { token, moveTo } = tokenMoving(movement('m1', 'stopped'));
		token._onMovementStopped();
		const continued = movement('m2', 'completed', ['m1']);
		moveTo(continued);
		token._onUpdateMovement(continued, {}, {});
		expect(reports()).toEqual([expect.objectContaining({ movementId: 'm1', stopped: true })]);
	});

	it('ignores an update for a Movement the token has already moved on from', () => {
		const { token } = tokenMoving(movement('m2', 'completed'));
		token._onUpdateMovement(movement('m1', 'completed'), {}, {});
		expect(reports()).toEqual([]);
	});

	it('says nothing while Movement Tracking is off', () => {
		tracking = false;
		const completed = movement('m1', 'completed');
		tokenMoving(completed).token._onUpdateMovement(completed, {}, {});
		expect(reports()).toEqual([]);
	});
});

describe('Ctrl+Z after a size change of a Form', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_onUpdate?: () => void;
	};
	const medium = { width: 1, height: 1, depth: 1, shape: 4 };
	const tiny = { width: 0.5, height: 0.5, depth: 0.5, shape: 4 };
	const before = { x: 300, y: 500, ...medium };

	/** What core stores for Ctrl+Z when a token moves. */
	const undoOf = (id: string, place: object) => ({
		type: 'update',
		data: [{ _id: id, _movementHistory: [structuredClone(place)] }],
		options: {
			movement: { [id]: { waypoints: [{ ...place, action: 'displace' }], method: 'undo' } },
		},
	});

	/** A token changes with the option of a Form, two spaces to the right of its last move. */
	function changes(
		origin: object,
		destination: object | null,
		{ viewed = true, earlier = before }: { viewed?: boolean; earlier?: object } = {},
	) {
		const { parent, getCenterPoint, getSnappedPosition } = standInScene().place(standInCreature());
		const layer = new (NimbleTokenLayer as unknown as new () => { history: object[] })();
		layer.history = [
			undoOf('t1', earlier),
			undoOf('t2', before),
			{ type: 'create', data: [{ _id: 't1' }], options: {} },
			{ type: 'update', data: [{ _id: 't1', hidden: true }], options: {} },
		];
		vi.stubGlobal('canvas', { scene: viewed ? parent : {}, tokens: layer });
		const token = new NimbleTokenDocument({
			id: 't1',
			parent,
			getCenterPoint,
			getSnappedPosition,
			_source: destination ?? origin,
		} as never) as unknown as {
			_onUpdate(changed: object, options: object, userId: string): void;
		};
		const move = destination && { _movement: { t1: { id: 'm1', origin, destination } } };
		token._onUpdate({}, { nimbleActorTransformSize: true, ...move }, 'user1');
		return layer.history;
	}

	const becomesTiny = (options?: { viewed: boolean }) =>
		changes({ x: 500, y: 500, ...medium }, { x: 525, y: 525, ...tiny }, options);

	beforeEach(() => {
		base._onUpdate = () => {};
	});

	afterEach(() => {
		delete base._onUpdate;
		vi.unstubAllGlobals();
	});

	it('goes back to a place on the grid, also when the token was at a corner of its space', () => {
		const [undo] = changes(
			{ x: 600, y: 500, ...tiny },
			{ x: 600, y: 500, ...medium },
			{
				earlier: { x: 350, y: 550, ...tiny },
			},
		);

		expect(undo).toMatchObject({
			options: { movement: { t1: { waypoints: [{ x: 300, y: 500, ...medium }] } } },
		});
	});

	it('does not give a token the size of a Form that ended, when the GM set another size', () => {
		const huge = { width: 3, height: 3, depth: 3, shape: 4 };
		// The end changes only the flag. The centre of the earlier place is in the same space.
		const [undo] = changes({ x: 500, y: 500, ...huge }, null);

		expect(undo).toEqual(undoOf('t1', { x: 200, y: 400, ...huge }));
	});

	it('takes back an earlier move, with the size that the token has now', () => {
		const [undo] = becomesTiny();

		expect(undo).toEqual(undoOf('t1', { x: 325, y: 525, ...tiny }));
	});

	it('is the same for other tokens and other changes', () => {
		const [, ...others] = becomesTiny();

		expect(others).toEqual([
			undoOf('t2', before),
			{ type: 'create', data: [{ _id: 't1' }], options: {} },
			{ type: 'update', data: [{ _id: 't1', hidden: true }], options: {} },
		]);
	});

	it('is the same when the token is on another scene', () => {
		expect(becomesTiny({ viewed: false })[0]).toEqual(undoOf('t1', before));
	});
});

describe('a module that stops moves', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_preUpdate?: (changed: Record<string, unknown>) => Promise<void>;
	};
	const place = { x: 500, y: 500, width: 1, height: 1, depth: 1, shape: 4 };
	const move = { movement: { t1: { waypoints: [place], method: 'undo' } } };
	const sizeChange = { nimbleActorTransformSize: true, ...move };
	let stopped: boolean;

	const update = (options: object) => {
		const token = new NimbleTokenDocument({ id: 't1' } as never) as unknown as {
			_preUpdate(changed: object, options: object, user: object): Promise<boolean | undefined>;
		};
		return token._preUpdate({ flags: { nimble: {} } }, options, {});
	};

	beforeEach(() => {
		// Core writes the place that it accepts, or removes it and keeps all other changes.
		base._preUpdate = async (changed) => {
			if (!stopped) Object.assign(changed, place);
		};
	});

	afterEach(() => {
		delete base._preUpdate;
	});

	it('also keeps the size that the token stored', async () => {
		stopped = true;

		await expect(update(sizeChange)).resolves.toBe(false);
	});

	it.each([
		['a size change that nothing stops', sizeChange, false],
		['a change of only the stored size', { nimbleActorTransformSize: true }, true],
		['another move', move, true],
	])('does not stop %s', async (_name, options, isStopped) => {
		stopped = isStopped;

		await expect(update(options)).resolves.not.toBe(false);
	});
});

describe('NimbleTokenDocument.prepareData', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		prepareData?: () => void;
		applyActiveEffects?: (phase: string) => void;
	};
	const original = { prepareData: base.prepareData, applyActiveEffects: base.applyActiveEffects };
	const phases: string[] = [];

	beforeEach(() => {
		phases.length = 0;
		base.applyActiveEffects = vi.fn((phase: string) => {
			phases.push(phase);
		});
		// Core's prepareData skips a lazy delta, else ends with the final phase.
		base.prepareData = vi.fn(function (this: { isLazyDelta?: boolean; actor?: unknown }) {
			if (this.isLazyDelta && this.actor) return;
			base.applyActiveEffects?.call(this, 'final');
		});
	});

	afterEach(() => {
		base.prepareData = original.prepareData;
		base.applyActiveEffects = original.applyActiveEffects;
	});

	function token(fields: Record<string, unknown>) {
		const document = new NimbleTokenDocument({ id: 't1' } as never) as unknown as {
			prepareData(): void;
		};
		Object.defineProperty(document, 'isLazyDelta', { value: fields.isLazyDelta ?? false });
		Object.defineProperty(document, 'actor', { value: fields.actor ?? { id: 'a1' } });
		return document;
	}

	it('applies the token changes of the phase after the rules (Multiply, round down), after final', () => {
		token({}).prepareData();

		expect(phases).toEqual(['final', 'afterRules']);
	});

	it('applies nothing for a lazy delta that core skips', () => {
		token({ isLazyDelta: true }).prepareData();

		expect(phases).toEqual([]);
	});

	it('a token. change of Multiply, round down halves the value, rounded down', () => {
		const config = CONFIG.ActiveEffect as unknown as Record<string, unknown>;
		const saved = { changeTypes: config.changeTypes, phases: config.phases };
		registerMultiplyDownChange();
		const changeTypes = config.changeTypes as Record<
			string,
			{ handler(target: object, change: object): unknown }
		>;
		// Core's token step: the actor's token changes of the phase, each by its change type.
		base.applyActiveEffects = function (
			this: { actor: { tokenActiveEffectChanges: Record<string, Array<{ type: string }>> } },
			phase: string,
		) {
			for (const change of this.actor.tokenActiveEffectChanges[phase] ?? []) {
				changeTypes[change.type]?.handler(this, change);
			}
		};
		const halve = { key: 'light.dim', type: MULTIPLY_DOWN_CHANGE, value: '0.5', priority: 10 };
		const document = token({
			actor: { id: 'a1', tokenActiveEffectChanges: { [AFTER_RULES_PHASE]: [halve] } },
		}) as unknown as { prepareData(): void; light: { dim: number } };
		document.light = { dim: 25 };

		document.prepareData();

		config.changeTypes = saved.changeTypes;
		config.phases = saved.phases;
		expect(document.light.dim).toBe(12);
	});
});

describe('NimbleTokenDocument.prepareBaseData', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		prepareBaseData?: () => void;
	};
	const original = base.prepareBaseData;

	beforeEach(() => {
		// Core gives a token with no name the name that its actor shows.
		base.prepareBaseData = function (this: { name: string; actor: { name: string } }) {
			this.name ||= this.actor.name;
		};
	});

	afterEach(() => {
		base.prepareBaseData = original;
	});

	function nameOf(tokenName: string, effects: object[]) {
		const actor = { name: 'Tessa (Owl)', _source: { name: 'Tessa' }, effects };
		const token = new NimbleTokenDocument({
			name: tokenName,
			_source: { name: tokenName },
			actor,
		} as never);
		token.prepareBaseData();
		return token.name;
	}

	const form = { id: 'e1', active: true, system: { form: { creature: { name: 'Owl' } } } };

	it('gives a token with no name the own name of its transformed actor', () => {
		expect(nameOf('', [form])).toBe('Tessa');
	});

	it('keeps the name of the token, and what core does for an actor in its normal form', () => {
		expect(nameOf('Scout', [form])).toBe('Scout');
		expect(nameOf('', [])).toBe('Tessa (Owl)');
	});
});

describe('NimbleTokenDocument._onDeltaMaterialized', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_onDeltaMaterialized?: () => void;
	};
	const original = base._onDeltaMaterialized;

	afterEach(() => {
		base._onDeltaMaterialized = original;
	});

	it('keeps the look of the token when its actor loads, for the end of an effect to compare', () => {
		const owl = { texture: { src: 'tokens/owl.webp' } };
		// Core prepares the token again, now with the effects of its actor.
		base._onDeltaMaterialized = function (this: { overrides: object }) {
			this.overrides = owl;
		};
		const token = new NimbleTokenDocument({
			overrides: {},
			_priorOverrides: {},
		} as never) as unknown as { _onDeltaMaterialized(): void; _priorOverrides: object };

		token._onDeltaMaterialized();

		expect(token._priorOverrides).toBe(owl);
	});

	describe('on a token that did not get the size of the Form', () => {
		afterEach(() => {
			vi.unstubAllGlobals();
		});

		const changedBy = 'another user';

		async function load({
			ready = true,
			isGM = true,
			isClone = false,
			changedBy = '',
			isLater = false,
		}) {
			vi.stubGlobal('game', {
				...game,
				ready,
				user: { id: 'me', isGM },
				users: { activeGM: { id: isGM ? 'me' : 'another user' } },
			});
			base._onDeltaMaterialized = () => {};
			const tessa = standInCreature();
			const creature = standInOwl({ token: { width: 0.5, height: 0.5, depth: 0.5 } });
			await startActorTransformation(tessa, { creature });
			const scene = standInScene();
			const token = scene.place(tessa, { x: 300, y: 500 });
			const document = new NimbleTokenDocument(token as never) as unknown as {
				_onDeltaMaterialized(): void;
			};
			if (!isClone) scene.tokens.set(token.id, document as never);

			if (changedBy) {
				const hooks = new CoreHooks();
				vi.stubGlobal('Hooks', hooks);
				registerActorTransformationHooks();
				hooks.call('createActiveEffect', { ...tessa.effects[0], parent: tessa }, {}, changedBy);
			}
			// Core loads the actor in the same step, after the hooks of the change.
			if (isLater) await Promise.resolve();
			document._onDeltaMaterialized();
			await new Promise((later) => setTimeout(later, 20));
			return placeOf(token);
		}

		it.each([
			['when its actor loads', {}],
			['when its actor loads after another user changed the Form', { changedBy, isLater: true }],
		])('gives it that size %s', async (_when, options) => {
			expect(await load(options)).toEqual({ x: 325, y: 525, width: 0.5, height: 0.5 });
		});

		it.each([
			['before the game is ready', { ready: false }],
			['for a user who is not the active GM', { isGM: false }],
			['for a copy that is not in the scene', { isClone: true }],
			['when another user changes the Form now: their client does it', { changedBy }],
		])('changes nothing %s', async (_when, options) => {
			expect(await load(options)).toEqual({ x: 300, y: 500, width: 1, height: 1 });
		});
	});
});

describe('NimbleTokenDocument._preCreate token texture', () => {
	const MYSTERY_MAN = 'icons/svg/mystery-man.svg';
	const STORED = 'https://nimble-nexus.example/paperforge/0006/400.png';
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_preCreate?: (...args: unknown[]) => Promise<boolean | undefined>;
	};
	const constWithDefault = CONST as { DEFAULT_TOKEN?: string };
	const previousDefault = constWithDefault.DEFAULT_TOKEN;
	const baseGame = game;
	const corePreCreate = vi.fn(async () => true as boolean | undefined);
	let actorsGet: (id: string) => unknown = () => undefined;

	function actorWithTexture(src: string | null, randomImg = false) {
		return {
			prototypeToken: {
				randomImg,
				texture: { src },
			},
		};
	}

	async function place(
		texture?: { src?: string | null },
		more: Record<string, unknown> = { _source: { flags: {}, delta: {} } },
	): Promise<ReturnType<typeof vi.fn>> {
		const updateSource = vi.fn();
		const data: Record<string, unknown> = {
			actorId: 'actor-1',
			updateSource,
			...more,
		};
		if (texture) data.texture = texture;
		const token = new NimbleTokenDocument(data as never) as unknown as {
			_preCreate(
				createData: unknown,
				options: unknown,
				user: unknown,
			): Promise<boolean | undefined>;
		};
		await token._preCreate({}, {}, {});
		return updateSource;
	}

	beforeEach(() => {
		constWithDefault.DEFAULT_TOKEN = MYSTERY_MAN;
		actorsGet = () => undefined;
		corePreCreate.mockReset();
		corePreCreate.mockResolvedValue(true);
		base._preCreate = corePreCreate;
		vi.stubGlobal('game', {
			...baseGame,
			actors: { get: (id: string) => actorsGet(id) },
		});
	});

	afterEach(() => {
		constWithDefault.DEFAULT_TOKEN = previousDefault;
		delete base._preCreate;
		vi.unstubAllGlobals();
	});

	it.each([MYSTERY_MAN, '', null])(
		'copies the actor texture onto a placed token whose texture is %s',
		async (tokenSrc) => {
			actorsGet = () => actorWithTexture(STORED);
			const updateSource = await place({ src: tokenSrc });
			expect(updateSource).toHaveBeenCalledWith({ texture: { src: STORED } });
		},
	);

	it('copies the actor texture onto a placed token that has no texture', async () => {
		actorsGet = () => actorWithTexture(STORED);
		const updateSource = await place();
		expect(updateSource).toHaveBeenCalledWith({ texture: { src: STORED } });
	});

	it('leaves a texture the placed token already has', async () => {
		actorsGet = () => actorWithTexture(STORED);
		const updateSource = await place({ src: 'worlds/test/tokens/boss.webp' });
		expect(updateSource).not.toHaveBeenCalled();
	});

	it.each([MYSTERY_MAN, '', null])('does not copy an actor texture of %s', async (actorSrc) => {
		actorsGet = () => actorWithTexture(actorSrc);
		const updateSource = await place({ src: MYSTERY_MAN });
		expect(updateSource).not.toHaveBeenCalled();
	});

	it('does not copy when the actor is missing', async () => {
		const updateSource = await place({ src: MYSTERY_MAN });
		expect(updateSource).not.toHaveBeenCalled();
	});

	it('does not copy a wildcard token texture', async () => {
		actorsGet = () => actorWithTexture(STORED, true);
		const updateSource = await place({ src: MYSTERY_MAN });
		expect(updateSource).not.toHaveBeenCalled();
	});

	it('does not copy when creation is rejected', async () => {
		actorsGet = () => actorWithTexture(STORED);
		corePreCreate.mockResolvedValue(false);
		const updateSource = await place({ src: MYSTERY_MAN });
		expect(updateSource).not.toHaveBeenCalled();
	});

	it('gives an unlinked token with no own data empty own data', async () => {
		const updateSource = await place(undefined, { _source: { flags: {}, delta: null } });
		expect(updateSource).toHaveBeenCalledWith({ delta: {} });
	});

	it.each([
		['a linked token', { actorLink: true, _source: { flags: {}, delta: null } }],
		['a token with own data', { _source: { flags: {}, delta: { name: 'Rex' } } }],
		['a token with no actor', { actorId: null, _source: { flags: {}, delta: null } }],
	])('gives no own data to %s', async (_name, more) => {
		const updateSource = await place(undefined, more);
		expect(updateSource).not.toHaveBeenCalledWith({ delta: {} });
	});
});

describe('a token that is made during a Form', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_preCreate?: (...args: unknown[]) => Promise<boolean | undefined>;
	};
	const wide = (spaces: number) => ({ width: spaces, height: spaces, depth: spaces });
	const tinyOwl = () => standInOwl({ size: 'tiny', token: wide(0.5) });

	beforeEach(() => {
		base._preCreate = async () => true;
	});

	afterEach(() => {
		delete base._preCreate;
	});

	/** Makes a token of the actor on a new scene, as a drop, a copy or Ctrl+Z of a deletion does. */
	async function make(actor: StandInCreature, data = {}, options = {}) {
		const token = standInScene().place(actor, { x: 300, y: 500, ...data });
		const { _source } = token;
		const document = new NimbleTokenDocument({
			...token,
			actorId: 'a1',
			texture: { src: 'tokens/tessa.webp' },
			updateSource: (changes: Partial<typeof _source>) => changeSource(_source, changes),
		} as never) as unknown as {
			_preCreate(data: object, options: object, user: object): Promise<unknown>;
		};
		await document._preCreate({}, options, {});
		return token;
	}

	it('has the size of the Form, around the place where it was put', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: tinyOwl() });

		const token = await make(tessa);

		expect(placeOf(token)).toEqual({ x: 325, y: 525, width: 0.5, height: 0.5 });
	});

	it('gets the size of the prototype token at the end', async () => {
		const tessa = standInCreature({ token: wide(2) });
		await startActorTransformation(tessa, { creature: tinyOwl() });
		const token = await make(tessa, wide(1));

		await endActorTransformation(tessa);

		expect(placeOf(token)).toMatchObject({ width: 2, height: 2 });
		expect(token._source.flags).toEqual({});
	});

	it('is a copy with the own size of the first token, when it is copied', async () => {
		const tessa = standInCreature();
		const first = standInScene().place(tessa, wide(3));
		await startActorTransformation(tessa, { creature: tinyOwl() });

		const copy = await make(tessa, structuredClone(first._source));
		expect(placeOf(copy)).toEqual(placeOf(first));

		await endActorTransformation(tessa);
		expect(placeOf(copy)).toMatchObject({ width: 3, height: 3 });
	});

	it('has its own size, when it comes back after the Form ended', async () => {
		const tessa = standInCreature();
		const first = standInScene().place(tessa, wide(3));
		await startActorTransformation(tessa, { creature: tinyOwl() });
		const deleted = structuredClone(first._source);
		await endActorTransformation(tessa);

		const token = await make(tessa, deleted, { isUndo: true });

		expect(placeOf(token)).toMatchObject({ width: 3, height: 3 });
		expect(token._source.flags).toEqual({});
	});

	it('gets its own size back at the end, when it is from before the Form', async () => {
		const tessa = standInCreature();
		await startActorTransformation(tessa, { creature: tinyOwl() });
		const token = await make(tessa, wide(3), { isUndo: true });
		expect(placeOf(token)).toMatchObject({ width: 0.5, height: 0.5 });

		await endActorTransformation(tessa);

		expect(placeOf(token)).toMatchObject({ width: 3, height: 3 });
	});

	it('is a normal token, when its actor is not transformed', async () => {
		const token = await make(standInCreature());

		expect(placeOf(token)).toEqual({ x: 300, y: 500, width: 1, height: 1 });
		expect(token._source.flags).toEqual({});
	});
});

describe('NimbleTokenDocument and the combat trackers', () => {
	type Globals = { game: { combats?: unknown }; ui: { combat?: unknown } };
	interface Overrides {
		name?: string;
		texture?: { src?: string };
		light?: { dim: number };
	}
	const globals = globalThis as unknown as Globals;
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		_renderActiveEffectChanges?: (prior: Overrides) => void;
	};
	const original = {
		update: base._renderActiveEffectChanges,
		combats: globals.game.combats,
		ui: globals.ui,
	};
	const changedLook = systemHookName('combatantLookChanged');
	const render = vi.fn();
	const owl: Overrides = { texture: { src: 'tokens/owl.webp' } };

	function combatantOf(tokenId: string, sceneId: string) {
		return { tokenId, sceneId, followToken: vi.fn() };
	}

	function changeToken(
		{ from, to }: { from: Overrides; to: Overrides },
		...combatants: ReturnType<typeof combatantOf>[]
	) {
		globals.game.combats = combatants.map((combatant) => ({ combatants: [combatant] }));
		vi.mocked(Hooks.callAll).mockClear();
		const token = new NimbleTokenDocument({
			id: 't1',
			parent: { id: 's1' },
			overrides: to,
		} as never) as unknown as { _renderActiveEffectChanges(prior: Overrides): void };
		token._renderActiveEffectChanges(structuredClone(from));
		return vi.mocked(Hooks.callAll).mock.calls.map(([name]) => name as string);
	}

	beforeEach(() => {
		// Core merges the new values into the ones from before.
		base._renderActiveEffectChanges = function (this: { overrides?: Overrides }, prior) {
			Object.assign(prior, this.overrides);
		};
		globals.ui = { ...original.ui, combat: { render } };
		render.mockClear();
	});

	afterEach(() => {
		base._renderActiveEffectChanges = original.update;
		globals.game.combats = original.combats;
		globals.ui = original.ui;
	});

	it.each([
		['image', { from: {}, to: owl }],
		['image back', { from: owl, to: {} }],
		['name', { from: {}, to: { name: 'Tessa (Owl)' } }],
	])('draws them again when its %s changes, in each combat', (_what, change) => {
		const here = combatantOf('t1', 's1');
		const otherCombat = combatantOf('t1', 's1');

		expect(changeToken(change, here, otherCombat)).toContain(changedLook);

		expect(here.followToken).toHaveBeenCalledOnce();
		expect(otherCombat.followToken).toHaveBeenCalledOnce();
		expect(render).toHaveBeenCalledOnce();
	});

	it('does not draw them again when effects change something else', () => {
		const change = { from: owl, to: { ...owl, light: { dim: 4 } } };

		expect(changeToken(change, combatantOf('t1', 's1'))).not.toContain(changedLook);
		expect(render).not.toHaveBeenCalled();
	});

	it('leaves the combatants of other tokens', () => {
		const other = combatantOf('t2', 's1');
		const otherScene = combatantOf('t1', 's2');

		expect(changeToken({ from: {}, to: owl }, other, otherScene)).not.toContain(changedLook);

		expect(other.followToken).not.toHaveBeenCalled();
		expect(otherScene.followToken).not.toHaveBeenCalled();
	});
});

describe('NimbleTokenDocument.hasStatusEffect', () => {
	const base = Object.getPrototypeOf(NimbleTokenDocument.prototype) as {
		hasStatusEffect?: (this: { actor?: Actor.Implementation }, statusId: string) => boolean;
	};

	beforeEach(() => {
		base.hasStatusEffect = function (statusId) {
			return (
				(this.actor as { statuses?: Set<string> } | undefined)?.statuses?.has(statusId) ?? false
			);
		};
	});

	afterEach(() => {
		delete base.hasStatusEffect;
	});

	function tokenOf(dormant: string[]) {
		const token = new NimbleTokenDocument({ id: 't1' } as never) as unknown as {
			actor: unknown;
			hasStatusEffect(statusId: string): boolean;
		};
		Object.defineProperty(token, 'actor', {
			value: { statuses: new Set(['blinded']), system: { dormantConditions: new Set(dormant) } },
		});
		return token;
	}

	it('tells Foundry that the creature is blind when Blinded works', () => {
		expect(tokenOf([]).hasStatusEffect('blinded')).toBe(true);
	});

	it('tells Foundry that the creature is not blind while Blinded is dormant', () => {
		expect(tokenOf(['blinded']).hasStatusEffect('blinded')).toBe(false);
	});
});
