import { SYSTEM_ID } from '#system';
import type { ApplyEffectNode } from '#types/effectTree.js';
import { TEMP_HP_KEPT_OPTION } from '#utils/actor/effectTempHp.js';
import { currentActorTransform } from '#utils/actorTransformation/currentActorTransform.js';
import { finishEnds } from '#utils/actorTransformation/finishEnds.js';
import { startActorTransformation } from '#utils/actorTransformation/startActorTransformation.js';
import {
	applyEffectFromCard,
	applyEffectSource,
	recordAppliedEffects,
} from '#utils/chat/applyEffectFromCard.js';
import * as cardEvents from '#utils/chat/cardEvents.js';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/actorTransformation.js';

const heldRoll = {
	id: 'held1',
	type: 'heldRoll',
	heldKind: 'advantage',
	value: 1,
	whichRoll: 'attacksOnHolder',
	usedUp: true,
};
const note = { id: 'note1', type: 'note', label: 'Watch', value: 4 };

const goblin = { uuid: 'Actor.goblin', name: 'Goblin', isOwner: true, effects: [] };
const itemEffect = {
	name: 'Condemned',
	toObject: () => ({
		_id: 'fx',
		name: 'Condemned',
		statuses: [],
		system: { lastsUntil: [], rules: [heldRoll, note] },
	}),
};
const item = {
	uuid: 'Actor.hero.Item.spell',
	actor: { uuid: 'Actor.hero', type: 'character', getRollData: () => ({}) },
	effects: { get: (id: string) => (id === 'fx' ? itemEffect : undefined) },
};

function applyNode(fields: Partial<ApplyEffectNode> = {}): ApplyEffectNode {
	return {
		id: 'node1',
		type: 'applyEffect',
		effectId: 'fx',
		recipient: 'targets',
		parentNode: null,
		parentContext: null,
		...fields,
	};
}

const card = {
	flags: { [SYSTEM_ID]: { itemUuid: item.uuid } },
	system: { targets: ['Scene.s.Token.goblin'] },
	update: vi.fn(async () => undefined),
};

describe('applyEffectFromCard with upcast rule raises', () => {
	const createEffect = vi.fn();
	let previousActiveEffect: unknown;

	beforeEach(() => {
		createEffect.mockReset().mockResolvedValue({ uuid: 'Actor.goblin.ActiveEffect.new' });
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) =>
				uuid === item.uuid ? item : uuid === 'Scene.s.Token.goblin' ? { actor: goblin } : null,
			),
		);
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => ({ uuid })),
		);
		previousActiveEffect = (CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect;
		(CONFIG as unknown as { ActiveEffect: object }).ActiveEffect = {
			documentClass: { create: createEffect, deleteDocuments: vi.fn() },
		};
	});

	afterEach(() => {
		(CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect = previousActiveEffect;
		vi.unstubAllGlobals();
	});

	async function appliedRules(node: ApplyEffectNode) {
		await applyEffectFromCard(card, node);
		const [data] = createEffect.mock.calls[0] as [{ system: { rules: unknown[] } }];
		return data.system.rules;
	}

	it('adds the raise to the field of the rule with that id, and leaves the other rules alone', async () => {
		const rules = await appliedRules(
			applyNode({ ruleRaises: [{ ruleId: 'held1', field: 'value', amount: 2 }] }),
		);

		expect(rules).toEqual([{ ...heldRoll, value: 3 }, note]);
	});

	it('leaves a field that is not a number, and a rule that is not there, alone', async () => {
		const rules = await appliedRules(
			applyNode({
				ruleRaises: [
					{ ruleId: 'held1', field: 'heldKind', amount: 2 },
					{ ruleId: 'held1', field: 'missing', amount: 2 },
					{ ruleId: 'gone', field: 'value', amount: 2 },
				],
			}),
		);

		expect(rules).toEqual([heldRoll, note]);
	});

	it('gives the same payload as before for a node with no raises', async () => {
		await applyEffectFromCard(card, applyNode());
		await applyEffectFromCard(card, applyNode({ ruleRaises: [] }));

		const [plain, empty] = createEffect.mock.calls.map(([data]) => data);
		expect(plain).toEqual({
			name: 'Condemned',
			statuses: [],
			system: { lastsUntil: [], rules: [heldRoll, note] },
			origin: item.uuid,
			type: 'nimble',
		});
		expect(empty).toEqual(plain);
	});
});

describe('applyEffectFromCard with upcast moment raises', () => {
	const createEffect = vi.fn();
	let previousActiveEffect: unknown;
	const nextTurns = (value: number | null) => ({
		kind: 'turn',
		boundary: 'end',
		clock: 'holder',
		span: 'nextTurn',
		value,
		units: null,
		who: null,
		event: null,
		effectName: '',
	});
	const asleep = {
		name: 'Asleep',
		system: { lastsUntil: [nextTurns(2)] },
		toObject: () => ({
			_id: 'sleep',
			name: 'Asleep',
			statuses: [],
			system: { lastsUntil: [nextTurns(2)] },
		}),
	};
	const spell = {
		uuid: 'Actor.hero.Item.cryo',
		actor: { uuid: 'Actor.hero', type: 'character', getRollData: () => ({}) },
		effects: { get: (id: string) => (id === 'sleep' ? asleep : undefined) },
	};
	const spellCard = { ...card, flags: { [SYSTEM_ID]: { itemUuid: spell.uuid } } };
	const raised = applyNode({ effectId: 'sleep', momentRaises: [{ index: 0, amount: 1 }] });

	beforeEach(() => {
		createEffect.mockReset().mockResolvedValue({ uuid: 'Actor.goblin.ActiveEffect.new' });
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) =>
				uuid === spell.uuid ? spell : uuid === 'Scene.s.Token.goblin' ? { actor: goblin } : null,
			),
		);
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => ({ uuid })),
		);
		previousActiveEffect = (CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect;
		(CONFIG as unknown as { ActiveEffect: object }).ActiveEffect = {
			documentClass: { create: createEffect, deleteDocuments: vi.fn() },
		};
	});

	afterEach(() => {
		(CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect = previousActiveEffect;
		vi.unstubAllGlobals();
	});

	it('shows the raised moment on the card row', () => {
		expect(applyEffectSource(spellCard, raised)?.lastsUntil).toEqual([nextTurns(3)]);
		expect(applyEffectSource(spellCard, applyNode({ effectId: 'sleep' }))?.lastsUntil).toEqual([
			nextTurns(2),
		]);
	});

	it('puts the raised moment on the copy', async () => {
		await applyEffectFromCard(spellCard, raised);

		const [data] = createEffect.mock.calls[0] as [{ system: { lastsUntil: unknown[] } }];
		expect(data.system.lastsUntil).toEqual([nextTurns(3)]);
	});

	it('raises the moment of a condition step', () => {
		const node = applyNode({
			effectId: null,
			condition: 'dazed',
			lastsUntil: [nextTurns(null)] as never,
			momentRaises: [{ index: 0, amount: 2 }],
		});

		expect(applyEffectSource(spellCard, node)?.lastsUntil).toEqual([nextTurns(3)]);
	});
});

describe('applyEffectFromCard for a node that a rule gives', () => {
	const createEffect = vi.fn();
	const fromStatusEffect = vi.fn();
	let previousActiveEffect: unknown;

	const featureEffect = {
		name: 'Marked',
		toObject: () => ({ _id: 'mark', name: 'Marked', statuses: [], system: { lastsUntil: [] } }),
	};
	const feature = {
		uuid: 'Actor.hero.Item.feature',
		effects: { get: (id: string) => (id === 'mark' ? featureEffect : undefined) },
	};

	beforeEach(() => {
		createEffect.mockReset().mockResolvedValue({ uuid: 'Actor.goblin.ActiveEffect.new' });
		fromStatusEffect.mockReset().mockImplementation(async (status: string) => {
			const source: Record<string, unknown> = { statuses: [status] };
			return {
				statuses: new Set([status]),
				updateSource: (data: Record<string, unknown>) => Object.assign(source, data),
				toObject: () => source,
			};
		});
		const documents: Record<string, unknown> = {
			[item.uuid]: item,
			[feature.uuid]: feature,
			'Scene.s.Token.goblin': { actor: goblin },
		};
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) => documents[uuid] ?? null),
		);
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => ({ uuid })),
		);
		vi.stubGlobal('Hooks', { call: vi.fn(() => true), callAll: vi.fn() });
		vi.stubGlobal('ActiveEffect', {
			implementation: { fromStatusEffect, create: createEffect, deleteDocuments: vi.fn() },
		});
		previousActiveEffect = (CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect;
		(CONFIG as unknown as { ActiveEffect: object }).ActiveEffect = {
			documentClass: { create: createEffect, deleteDocuments: vi.fn() },
		};
	});

	afterEach(() => {
		(CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect = previousActiveEffect;
		vi.unstubAllGlobals();
	});

	it('applies a copy of the effect of the item the node names, with that item as its origin', async () => {
		await applyEffectFromCard(
			card,
			applyNode({ effectId: 'mark', effectItemUuid: feature.uuid, condition: 'dazed' }),
		);

		const [data] = createEffect.mock.calls[0] as [Record<string, unknown>];
		expect(data).toMatchObject({ name: 'Marked', origin: feature.uuid, type: 'nimble' });
		expect(
			applyEffectSource(card, applyNode({ effectId: 'mark', effectItemUuid: feature.uuid })),
		).toMatchObject({ name: 'Marked' });
	});

	it('puts the raised moment on the copy of a condition step', async () => {
		const moment = {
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
		await applyEffectFromCard(
			card,
			applyNode({
				effectId: null,
				condition: 'dazed',
				lastsUntil: [moment] as never,
				momentRaises: [{ index: 0, amount: 1 }],
			}),
		);

		const [data] = createEffect.mock.calls[0] as [{ system: { lastsUntil: unknown[] } }];
		expect(data.system.lastsUntil).toEqual([{ ...moment, value: 2 }]);
	});

	it('ties Latched to the creature that used the card, and leaves another condition untied', async () => {
		await applyEffectFromCard(card, applyNode({ effectId: null, condition: 'latched' }));
		const [latched] = createEffect.mock.calls[0] as [{ flags?: Record<string, unknown> }];
		expect(latched.flags).toEqual({ [SYSTEM_ID]: { heldActorUuid: 'Actor.hero' } });

		createEffect.mockClear();
		await applyEffectFromCard(card, applyNode({ effectId: null, condition: 'dazed' }));
		const [dazed] = createEffect.mock.calls[0] as [{ flags?: Record<string, unknown> }];
		expect(dazed.flags).toBeUndefined();
	});

	it('reads no core duration from a condition node', async () => {
		const legacy = {
			...applyNode({ effectId: null, condition: 'dazed' }),
			duration: { rounds: 2, turns: null, seconds: null },
		} as ApplyEffectNode;

		expect(applyEffectSource(card, legacy)).not.toHaveProperty('coreDuration');

		await applyEffectFromCard(card, legacy);

		const [data] = createEffect.mock.calls[0] as [Record<string, unknown>];
		expect(data.statuses).toEqual(['dazed']);
		expect(data).not.toHaveProperty('duration');
	});
});

describe('applyEffectFromCard when the holder keeps the effect it had', () => {
	const turnMoment = {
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
	const shortEffect = {
		name: 'Condemned',
		toObject: () => ({
			_id: 'fx',
			name: 'Condemned',
			statuses: [],
			system: { lastsUntil: [turnMoment] },
		}),
	};
	const source = { ...item, effects: { get: () => shortEffect } };
	const holder = {
		uuid: 'Actor.goblin',
		name: 'Goblin',
		isOwner: true,
		effects: [
			{
				id: 'old',
				uuid: 'Actor.goblin.ActiveEffect.old',
				name: 'Condemned',
				origin: item.uuid,
				statuses: new Set(),
				system: { lastsUntil: [{ ...turnMoment, kind: 'time', value: 10, units: 'rounds' }] },
			},
		],
	};
	const createEffect = vi.fn();
	let previousActiveEffect: unknown;

	beforeEach(() => {
		card.update.mockClear();
		createEffect.mockReset();
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) =>
				uuid === item.uuid ? source : uuid === 'Scene.s.Token.goblin' ? { actor: holder } : null,
			),
		);
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => ({ uuid })),
		);
		vi.stubGlobal('ui', { notifications: { info: vi.fn(), warn: vi.fn() } });
		previousActiveEffect = (CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect;
		(CONFIG as unknown as { ActiveEffect: object }).ActiveEffect = {
			documentClass: { create: createEffect, deleteDocuments: vi.fn() },
		};
	});

	afterEach(() => {
		(CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect = previousActiveEffect;
		vi.unstubAllGlobals();
	});

	it('records that the effect stays on the holder, and does not say that it went on no creature', async () => {
		await applyEffectFromCard(card, applyNode());

		expect(createEffect).not.toHaveBeenCalled();
		expect(ui.notifications?.info).not.toHaveBeenCalled();
		expect(card.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.appliedEffects.node1`]: [
				{ effectUuid: 'Actor.goblin.ActiveEffect.old', actorName: 'Goblin', stays: true },
			],
		});
	});
});

describe('applyEffectFromCard with stacks', () => {
	const applyEffectToActor = vi.fn();
	const addCardEvents = vi.fn(async (..._args: unknown[]) => true);
	let fromCard: typeof import('#utils/chat/applyEffectFromCard.js');

	beforeEach(async () => {
		card.update.mockClear();
		addCardEvents.mockClear();
		applyEffectToActor.mockReset().mockResolvedValue({
			effectUuid: 'Actor.goblin.ActiveEffect.fx',
			actorName: 'Goblin',
			stacks: 3,
			stackReached: {
				count: 3,
				stackedName: 'Condemned',
				gainedName: 'Stone',
				gainedUuid: 'Actor.goblin.ActiveEffect.stone',
			},
		});
		vi.resetModules();
		vi.doMock('#utils/actor/applyEffectToActor.js', async (importOriginal) => ({
			...(await importOriginal<object>()),
			applyEffectToActor,
		}));
		vi.doMock('#utils/chat/cardEvents.js', async (importOriginal) => ({
			...(await importOriginal<object>()),
			addCardEvents,
		}));
		fromCard = await import('#utils/chat/applyEffectFromCard.js');
		vi.doUnmock('#utils/actor/applyEffectToActor.js');
		vi.doUnmock('#utils/chat/cardEvents.js');
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) =>
				uuid === item.uuid ? item : uuid === 'Scene.s.Token.goblin' ? { actor: goblin } : null,
			),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('records the count; the stack-up writes the line of the count reached, not the card', async () => {
		await fromCard.applyEffectFromCard(card, applyNode());

		expect(card.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.appliedEffects.node1`]: [
				{ effectUuid: 'Actor.goblin.ActiveEffect.fx', actorName: 'Goblin', stacks: 3 },
			],
		});
		expect(addCardEvents).not.toHaveBeenCalled();
	});

	it('gives the caller what the count reached, which the record does not keep', async () => {
		const [applied] = await fromCard.applyEffectFromCard(card, applyNode());

		expect(applied.stackReached?.gainedUuid).toBe('Actor.goblin.ActiveEffect.stone');
	});
});

describe('applyEffectFromCard for each creature that fails', () => {
	const applyEffectToActor = vi.fn();
	let fromCard: typeof import('#utils/chat/applyEffectFromCard.js');
	const tessa = { uuid: 'Actor.tessa', name: 'Tessa', isOwner: true, effects: [] };
	const before = { effectUuid: 'Actor.grug.ActiveEffect.fx', actorName: 'Grug' };
	const savers = applyNode({ recipient: 'savers', parentContext: 'failedSave' });
	const hostCard = () => ({
		...card,
		id: 'card1',
		flags: { [SYSTEM_ID]: { itemUuid: item.uuid, appliedEffects: { node1: [before] } } },
		update: vi.fn(async () => undefined),
	});

	beforeEach(async () => {
		applyEffectToActor.mockReset().mockImplementation(async (actor: { name: string }) => ({
			effectUuid: `Actor.${actor.name}.ActiveEffect.fx`,
			actorName: actor.name,
		}));
		vi.resetModules();
		vi.doMock('#utils/actor/applyEffectToActor.js', async (importOriginal) => ({
			...(await importOriginal<object>()),
			applyEffectToActor,
		}));
		fromCard = await import('#utils/chat/applyEffectFromCard.js');
		vi.doUnmock('#utils/actor/applyEffectToActor.js');
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) =>
				uuid === item.uuid ? item : uuid === 'Scene.s.Token.goblin' ? { actor: goblin } : null,
			),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('puts it on the one saver it is given, adds to the record, and gives what it applied', async () => {
		const host = hostCard();

		const applied = await fromCard.applyEffectFromCard(host, savers, {
			recipients: [tessa as never],
		});

		expect(applyEffectToActor).toHaveBeenCalledTimes(1);
		expect(applyEffectToActor).toHaveBeenCalledWith(
			tessa,
			expect.objectContaining({ cardId: 'card1' }),
		);
		const entry = { effectUuid: 'Actor.Tessa.ActiveEffect.fx', actorName: 'Tessa' };
		expect(applied).toEqual([entry]);
		expect(host.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.appliedEffects.node1`]: [before, entry],
		});
	});

	it('with a click, puts it on the targets of the card', async () => {
		await fromCard.applyEffectFromCard(hostCard(), savers);

		expect(applyEffectToActor).toHaveBeenCalledWith(goblin, expect.anything());
	});

	it('takes one entry out of the record', async () => {
		const host = hostCard();

		await fromCard.forgetAppliedEffect(host, 'node1', before.effectUuid);

		expect(host.update).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.appliedEffects.node1`]: [] });
	});

	it('keeps an addition that lands while a take-back of the same node waits', async () => {
		const host = {
			...hostCard(),
			update: vi.fn(async (changes: Record<string, unknown>) => {
				await new Promise((resolve) => setTimeout(resolve, 5));
				const record = changes[`flags.${SYSTEM_ID}.appliedEffects.node1`];
				(
					host.flags[SYSTEM_ID] as { appliedEffects: Record<string, unknown> }
				).appliedEffects.node1 = record;
			}),
		};
		const added = { effectUuid: 'Actor.Tessa.ActiveEffect.fx', actorName: 'Tessa' };

		await Promise.all([
			fromCard.recordAppliedEffects(host, 'node1', [added]),
			fromCard.forgetAppliedEffect(host, 'node1', before.effectUuid),
		]);

		expect(host.flags[SYSTEM_ID].appliedEffects.node1).toEqual([added]);
	});
});

describe('applyEffectFromCard for a step that gives a move', () => {
	const applyEffectToActor = vi.fn();
	const offersWithAppliedRecord = vi.fn();
	let fromCard: typeof import('#utils/chat/applyEffectFromCard.js');
	const move = {
		id: 'mv',
		type: 'move',
		kind: 'free',
		recipient: 'self',
		distance: '6',
		distanceBySize: {},
		ignoreDifficultTerrain: false,
		direction: 'any',
		parentNode: null,
		parentContext: null,
	};
	const giver = applyNode({ recipient: 'targets', moveNodeId: 'mv' });
	const entry = { effectUuid: 'Actor.Goblin.ActiveEffect.fx', actorName: 'Goblin' };
	const moveCard = (record?: unknown[]) => ({
		id: 'card1',
		type: 'feature',
		speaker: { actor: 'hero' },
		flags: {
			[SYSTEM_ID]: {
				itemUuid: item.uuid,
				...(record ? { appliedEffects: { node1: record } } : {}),
			},
		},
		system: {
			targets: ['Scene.s.Token.goblin'],
			activation: { effects: [giver, move] },
			movementOffers: [],
		},
		update: vi.fn(async () => undefined),
	});

	beforeEach(async () => {
		applyEffectToActor.mockReset().mockImplementation(async (actor: { name: string }) => ({
			effectUuid: `Actor.${actor.name}.ActiveEffect.fx`,
			actorName: actor.name,
		}));
		offersWithAppliedRecord
			.mockReset()
			.mockImplementation((_card: unknown, _nodeId: string, record: unknown[]) =>
				record.length ? [{ id: 'mv.hero' }] : [],
			);
		vi.resetModules();
		vi.doMock('#utils/actor/applyEffectToActor.js', async (importOriginal) => ({
			...(await importOriginal<object>()),
			applyEffectToActor,
		}));
		vi.doMock('#utils/movement/movementOffers.js', async (importOriginal) => ({
			...(await importOriginal<object>()),
			offersWithAppliedRecord,
		}));
		vi.doMock('#utils/documents/cardSchemaHas.js', () => ({ cardSchemaHas: () => true }));
		fromCard = await import('#utils/chat/applyEffectFromCard.js');
		vi.doUnmock('#utils/actor/applyEffectToActor.js');
		vi.doUnmock('#utils/movement/movementOffers.js');
		vi.doUnmock('#utils/documents/cardSchemaHas.js');
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) =>
				uuid === item.uuid ? item : uuid === 'Scene.s.Token.goblin' ? { actor: goblin } : null,
			),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('records the application and makes the offer of the move in one write', async () => {
		const host = moveCard();

		await fromCard.applyEffectFromCard(host, giver);

		expect(host.update).toHaveBeenCalledTimes(1);
		expect(host.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.appliedEffects.node1`]: [entry],
			'system.movementOffers': [{ id: 'mv.hero' }],
		});
	});

	it('drops the offer of the move when the take-back empties the record', async () => {
		const host = moveCard([entry]);

		await fromCard.forgetAppliedEffect(host, 'node1', entry.effectUuid);

		expect(host.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.appliedEffects.node1`]: [],
			'system.movementOffers': [],
		});
	});

	it('writes only the record for a step that gives no move', async () => {
		const host = {
			...moveCard(),
			system: { targets: ['Scene.s.Token.goblin'], activation: { effects: [applyNode()] } },
		};

		await fromCard.applyEffectFromCard(host, applyNode());

		expect(host.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.appliedEffects.node1`]: [entry],
		});
	});
});

describe('applyEffectFromCard with an effect that is a transformation', () => {
	const addEvents = vi.spyOn(cardEvents, 'addCardEvents').mockResolvedValue(true);
	const owl = standInOwl();
	const transformation = {
		creature: { uuid: owl.uuid, name: 'Owl', img: 'portraits/owl.webp' },
		look: { name: 'own', art: 'form', vision: 'own', light: 'own' },
		numbers: {
			hp: 'keep',
			armor: 'keep',
			saves: 'higher',
			speeds: 'higher',
			size: 'form',
			defenses: 'keep',
		},
		keep: { spells: false },
		always: [],
		never: [],
		moreAbilities: [],
		endable: true,
	};
	const beastshift = (creatureUuid = owl.uuid) => ({
		name: 'Beastshift',
		toObject: () => ({
			_id: 'fx',
			name: 'Beastshift',
			img: 'icons/beastshift.webp',
			statuses: [],
			system: {
				lastsUntil: [],
				rules: [],
				changes: [],
				transformation: {
					...transformation,
					creature: { ...transformation.creature, uuid: creatureUuid },
				},
			},
		}),
	});
	const owned = <T extends object>(actor: T) => Object.assign(actor, { isOwner: true });

	/** `user`: the creature that uses the item; a druid when not given. */
	function cardFor(effect: ReturnType<typeof beastshift>, targets: object[], user?: object) {
		const shifter = {
			uuid: 'Actor.druid.Item.shift',
			actor: user ?? { uuid: 'Actor.druid', type: 'character', getRollData: () => ({}) },
			effects: { get: (id: string) => (id === 'fx' ? effect : undefined) },
		};
		const tokens = targets.map((_, index) => `Scene.s.Token.t${index}`);
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn((uuid: string) => {
				if (uuid === shifter.uuid) return shifter;
				const index = tokens.indexOf(uuid);
				return index >= 0 ? { actor: targets[index] } : null;
			}),
		);
		return {
			id: 'card1',
			flags: { [SYSTEM_ID]: { itemUuid: shifter.uuid } },
			system: { targets: tokens },
			update: vi.fn(async () => undefined),
		};
	}

	beforeEach(() => {
		addEvents.mockClear();
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => (uuid === owl.uuid ? owl : null)),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("turns each target into the creature, as the item's effect with its settings", async () => {
		const tessa = owned(standInCreature({ name: 'Tessa' }));
		const card = cardFor(beastshift(), [tessa]);

		const applied = await applyEffectFromCard(card, applyNode());

		expect(currentActorTransform(tessa)).toMatchObject({
			name: 'Owl',
			numbers: { saves: 'higher', speeds: 'higher' },
			keep: { groups: { spells: false, weapons: true } },
		});
		expect(tessa.effects[0]).toMatchObject({
			name: 'Beastshift',
			origin: 'Actor.druid.Item.shift',
		});
		expect(applied).toEqual([expect.objectContaining({ actorName: 'Tessa', form: 'Owl' })]);
	});

	it("names each target on the card as it was, also when the Form takes the creature's name", async () => {
		const tessa = owned(standInCreature({ name: 'Tessa' }));
		const effect = beastshift();
		const data = effect.toObject();
		data.system.transformation.look = { ...transformation.look, name: 'form' };
		const card = cardFor({ ...effect, toObject: () => structuredClone(data) }, [tessa]);

		const applied = await applyEffectFromCard(card, applyNode());

		expect(tessa.name).toBe('Owl');
		expect(applied).toEqual([expect.objectContaining({ actorName: 'Tessa', form: 'Owl' })]);
	});

	it('goes on the other targets, and says on the card that one is already transformed', async () => {
		const tessa = owned(standInCreature({ name: 'Tessa' }));
		const worg = owned(standInCreature({ name: 'Worg', type: 'npc' }));
		await startActorTransformation(worg, { creature: standInOwl() });
		const card = cardFor(beastshift(), [worg, tessa]);

		const applied = await applyEffectFromCard(card, applyNode());

		expect(applied.map(({ actorName }) => actorName)).toEqual(['Tessa']);
		expect(addEvents).toHaveBeenCalledWith(card, [
			expect.objectContaining({
				kind: 'formRefused',
				text: { key: 'NIMBLE.chat.applyEffect.notOn.alreadyTransformed', data: { names: 'Worg' } },
				about: [worg.uuid],
			}),
		]);
	});

	it('changes nothing and says why when the creature cannot be found', async () => {
		const tessa = owned(standInCreature({ name: 'Tessa' }));
		const card = cardFor(beastshift('Actor.gone'), [tessa]);

		const applied = await applyEffectFromCard(card, applyNode());

		expect(applied).toEqual([]);
		expect(currentActorTransform(tessa)).toBeNull();
		expect(addEvents).toHaveBeenCalledWith(card, [
			expect.objectContaining({
				text: { key: 'NIMBLE.chat.applyEffect.notOn.creatureNotFound', data: { names: 'Tessa' } },
			}),
		]);
	});

	it('does not turn the Party Inventory into the creature, and says so', async () => {
		const party = owned(standInCreature({ name: 'Party', type: 'partyInventory' }));
		const card = cardFor(beastshift(), [party]);

		expect(await applyEffectFromCard(card, applyNode())).toEqual([]);
		expect(addEvents).toHaveBeenCalledWith(card, [
			expect.objectContaining({
				text: { key: 'NIMBLE.chat.applyEffect.notOn.notACreature', data: { names: 'Party' } },
			}),
		]);
	});

	it('the Form names the item that gave it by its identifier, for the form conditions', async () => {
		const tessa = owned(standInCreature({ name: 'Tessa' }));
		const shifter = { uuid: 'Actor.druid.Item.shift', system: { identifier: 'owl-shape' } };
		vi.stubGlobal(
			'fromUuid',
			vi.fn(async (uuid: string) => ({ [owl.uuid]: owl, [shifter.uuid]: shifter })[uuid] ?? null),
		);

		await applyEffectFromCard(cardFor(beastshift(), [tessa]), applyNode());

		expect(currentActorTransform(tessa)?.identifier).toBe('owl-shape');
	});

	it('links the temp HP of the linked temp healing roll to the Form', async () => {
		const tessa = owned(
			standInCreature({
				name: 'Tessa',
				system: { attributes: { hp: { value: 10, max: 10, temp: 0 } } },
			}),
		);
		const create = tessa.createEmbeddedDocuments;
		tessa.createEmbeddedDocuments = async (type, data, options) => {
			const made = (await create(type, data, options)) ?? [];
			for (const effect of made) Object.assign(effect, { update: vi.fn(async () => undefined) });
			return made;
		};
		const healing = {
			id: 'h1',
			type: 'healing',
			healingType: 'tempHealing',
			roll: { total: 5 },
			parentNode: null,
			parentContext: null,
		};
		const card = Object.assign(cardFor(beastshift(), [tessa]), {
			system: { targets: ['Scene.s.Token.t0'], activation: { effects: [healing] } },
		});

		await applyEffectFromCard(card, applyNode({ tempHealingNodeId: 'h1' }));

		const form = tessa.effects.find((effect) => effect.system.form) as unknown as {
			update: ReturnType<typeof vi.fn>;
		};
		expect(tessa.source.system.attributes.hp).toMatchObject({ temp: 5 });
		expect(form.update).toHaveBeenCalledWith({ 'system.tempHp': 5 });
	});

	describe('a change of form', () => {
		const rat = standInOwl({ name: 'Rat', img: 'portraits/rat.webp' });
		const ratShift = () => {
			const effect = beastshift(rat.uuid);
			const data = effect.toObject();
			data.name = 'Ratshift';
			data.system.transformation.creature.name = 'Rat';
			return { ...effect, toObject: () => structuredClone(data) };
		};
		const actorTransformWith = (settings: object) => {
			const effect = beastshift();
			const data = effect.toObject();
			Object.assign(data.system.transformation, settings);
			return { ...effect, toObject: () => structuredClone(data) };
		};
		const gore = { name: 'Gore', type: 'monsterFeature', system: {} };

		beforeEach(() => {
			vi.stubGlobal(
				'fromUuid',
				vi.fn(async (uuid: string) => ({ [owl.uuid]: owl, [rat.uuid]: rat })[uuid] ?? null),
			);
		});

		it('ends the current Form of the user, then starts the new one from its own body', async () => {
			const tessa = owned(
				standInCreature({
					name: 'Tessa',
					system: { attributes: { hp: { value: 12, max: 20, temp: 0 } } },
				}),
			);
			await applyEffectFromCard(
				cardFor(
					actorTransformWith({ moreAbilities: [gore], keepAtEnd: { hp: false } }),
					[tessa],
					tessa,
				),
				applyNode(),
			);
			(tessa.source.system.attributes.hp as { value: number }).value = 5;

			const applied = await applyEffectFromCard(cardFor(ratShift(), [tessa], tessa), applyNode());

			expect(applied).toEqual([expect.objectContaining({ actorName: 'Tessa', form: 'Rat' })]);
			expect(currentActorTransform(tessa)?.name).toBe('Rat');
			expect(tessa.effects.map(({ name }) => name)).toEqual(['Ratshift']);
			expect(tessa.items.map(({ name }) => name)).toEqual([]);
			expect(tessa.source.system.attributes.hp).toMatchObject({ value: 12 });
		});

		it('refuses the change, and keeps the current Form, when it has no End transformation', async () => {
			const tessa = owned(standInCreature({ name: 'Tessa' }));
			await applyEffectFromCard(
				cardFor(actorTransformWith({ endable: false }), [tessa], tessa),
				applyNode(),
			);
			const card = cardFor(ratShift(), [tessa], tessa);

			expect(await applyEffectFromCard(card, applyNode())).toEqual([]);
			expect(currentActorTransform(tessa)?.name).toBe('Owl');
			expect(addEvents).toHaveBeenLastCalledWith(card, [
				expect.objectContaining({
					text: {
						key: 'NIMBLE.chat.applyEffect.notOn.noEndTransformation',
						data: { names: 'Tessa' },
					},
				}),
			]);
		});

		it("refuses another creature's form, also with the same owner", async () => {
			const tessa = owned(standInCreature({ name: 'Tessa' }));
			const kira = owned(standInCreature({ name: 'Kira' }));
			await applyEffectFromCard(cardFor(beastshift(), [tessa], tessa), applyNode());

			expect(await applyEffectFromCard(cardFor(ratShift(), [tessa], kira), applyNode())).toEqual(
				[],
			);
			expect(currentActorTransform(tessa)?.name).toBe('Owl');
		});

		it('leaves the actor in its normal form, and says why, when the new Form fails to start', async () => {
			const tessa = owned(
				standInCreature({
					name: 'Tessa',
					system: { attributes: { hp: { value: 12, max: 20, temp: 0 } } },
				}),
			);
			await applyEffectFromCard(
				cardFor(actorTransformWith({ keepAtEnd: { hp: false } }), [tessa], tessa),
				applyNode(),
			);
			(tessa.source.system.attributes.hp as { value: number }).value = 5;
			const create = tessa.createEmbeddedDocuments;
			tessa.createEmbeddedDocuments = async (type, data, options) => {
				if (type === 'ActiveEffect') throw new Error('The server refused it');
				return create(type, data, options);
			};
			const card = cardFor(ratShift(), [tessa], tessa);
			vi.spyOn(console, 'error').mockImplementation(() => undefined);

			expect(await applyEffectFromCard(card, applyNode())).toEqual([]);
			expect(currentActorTransform(tessa)).toBeNull();
			expect(tessa.effects).toEqual([]);
			expect(tessa.source.system.attributes.hp).toMatchObject({ value: 12 });
			expect(addEvents).toHaveBeenLastCalledWith(card, [
				expect.objectContaining({
					text: { key: 'NIMBLE.chat.applyEffect.notOn.notStarted', data: { names: 'Tessa' } },
				}),
			]);
		});

		describe('with temp HP linked to the current Form', () => {
			type Linked = { system: { tempHp?: number | null } };
			const hp = (actor: ReturnType<typeof standInCreature>) =>
				actor.source.system.attributes.hp as { temp: number };
			const linkedTo = (actor: ReturnType<typeof standInCreature>, name: string) =>
				(actor.effects.find((effect) => effect.name === name) as unknown as Linked | undefined)
					?.system.tempHp;

			/** As core and the delete hook: an effect can be updated, and its end takes back its temp HP. */
			function withTempHp() {
				const tessa = owned(
					standInCreature({
						name: 'Tessa',
						system: { attributes: { hp: { value: 10, max: 10, temp: 0 } } },
					}),
				);
				// The prepared data that a grant reads.
				Object.defineProperty(tessa, 'system', { get: () => tessa.source.system });
				const create = tessa.createEmbeddedDocuments;
				tessa.createEmbeddedDocuments = async (type, data, options) => {
					const made = (await create(type, data, options)) ?? [];
					for (const effect of made) {
						Object.assign(effect, {
							update: async (changes: Record<string, number | null>) => {
								(effect as unknown as Linked).system.tempHp = changes['system.tempHp'];
							},
						});
					}
					return made;
				};
				const remove = tessa.deleteEmbeddedDocuments;
				tessa.deleteEmbeddedDocuments = async (type, ids, options?: Record<string, unknown>) => {
					const going = tessa.effects.filter((effect) => ids.includes(effect.id ?? ''));
					await remove(type, ids);
					if (type !== 'ActiveEffect') return;
					for (const effect of going) {
						if (options?.[TEMP_HP_KEPT_OPTION] === effect.id) continue;
						const given = (effect as unknown as Linked).system.tempHp ?? 0;
						hp(tessa).temp = Math.max(0, hp(tessa).temp - given);
					}
				};
				return tessa;
			}

			function shiftCard(effect: ReturnType<typeof beastshift>, actor: object, temp: number) {
				const healing = {
					id: 'h1',
					type: 'healing',
					healingType: 'tempHealing',
					roll: { total: temp },
					parentNode: null,
					parentContext: null,
				};
				return Object.assign(cardFor(effect, [actor], actor), {
					system: { targets: ['Scene.s.Token.t0'], activation: { effects: [healing] } },
				});
			}
			const temp = { tempHealingNodeId: 'h1' };

			it('takes the temp HP of the old Form back before the new Form gives its own', async () => {
				const tessa = withTempHp();
				await applyEffectFromCard(shiftCard(actorTransformWith({}), tessa, 5), applyNode(temp));

				await applyEffectFromCard(shiftCard(ratShift(), tessa, 4), applyNode(temp));

				expect(hp(tessa).temp).toBe(4);
				expect(linkedTo(tessa, 'Ratshift')).toBe(4);
			});

			it('keeps them, linked to the new Form, when the old Form keeps them on a change', async () => {
				const tessa = withTempHp();
				await applyEffectFromCard(
					shiftCard(actorTransformWith({ keepTempHpOnChange: true }), tessa, 5),
					applyNode(temp),
				);
				hp(tessa).temp = 3;

				await applyEffectFromCard(shiftCard(ratShift(), tessa, 0), applyNode(temp));

				expect(hp(tessa).temp).toBe(3);
				expect(linkedTo(tessa, 'Ratshift')).toBe(3);
			});

			it('never adds the kept temp HP to the temp HP of the new Form', async () => {
				const tessa = withTempHp();
				await applyEffectFromCard(
					shiftCard(actorTransformWith({ keepTempHpOnChange: true }), tessa, 5),
					applyNode(temp),
				);

				await applyEffectFromCard(shiftCard(ratShift(), tessa, 4), applyNode(temp));
				expect(hp(tessa).temp).toBe(5);
				expect(linkedTo(tessa, 'Ratshift')).toBe(5);
			});

			it.each([
				['goes back', false, 2],
				['keeps the current temp HP', true, 0],
			])(
				'leaves the normal form correct when the new Form fails and the old one %s',
				async (_end, keep, after) => {
					const tessa = withTempHp();
					hp(tessa).temp = 2;
					await applyEffectFromCard(
						shiftCard(
							actorTransformWith({ keepTempHpOnChange: true, keepAtEnd: { tempHp: keep } }),
							tessa,
							5,
						),
						applyNode(temp),
					);
					const create = tessa.createEmbeddedDocuments;
					tessa.createEmbeddedDocuments = async (type, data, options) => {
						if (type === 'ActiveEffect') throw new Error('The server refused it');
						return create(type, data, options);
					};
					vi.spyOn(console, 'error').mockImplementation(() => undefined);

					await applyEffectFromCard(shiftCard(ratShift(), tessa, 0), applyNode(temp));

					expect(currentActorTransform(tessa)).toBeNull();
					expect(hp(tessa).temp).toBe(after);
				},
			);

			it('gives back the temp HP from before the first Form when the last one goes back', async () => {
				const tessa = withTempHp();
				hp(tessa).temp = 2;
				await applyEffectFromCard(
					shiftCard(
						actorTransformWith({ keepTempHpOnChange: true, keepAtEnd: { tempHp: false } }),
						tessa,
						5,
					),
					applyNode(temp),
				);
				const rat = ratShift();
				const data = rat.toObject();
				Object.assign(data.system.transformation, { keepAtEnd: { tempHp: false } });
				const goingBack = { ...rat, toObject: () => structuredClone(data) };
				await applyEffectFromCard(shiftCard(goingBack, tessa, 0), applyNode(temp));
				expect(hp(tessa).temp).toBe(5);

				await finishEnds(tessa as never, currentActorTransform(tessa)?.effectId);

				expect(currentActorTransform(tessa)).toBeNull();
				expect(hp(tessa).temp).toBe(2);
			});
		});
	});

	describe('with the creature from a list, or None', () => {
		const rat = standInOwl({ name: 'Rat', img: 'portraits/rat.webp' });
		const ref = (creature: { uuid: string; name: string; img: string }) => ({
			uuid: creature.uuid,
			name: creature.name,
			img: creature.img,
		});
		const shiftWith = (settings: object) => {
			const effect = beastshift();
			const data = effect.toObject();
			Object.assign(data.system.transformation, settings);
			return { ...effect, toObject: () => structuredClone(data) };
		};

		beforeEach(() => {
			vi.stubGlobal(
				'fromUuid',
				vi.fn(async (uuid: string) => ({ [owl.uuid]: owl, [rat.uuid]: rat })[uuid] ?? null),
			);
		});

		it('turns every target into the creature that the user chose', async () => {
			const tessa = owned(standInCreature({ name: 'Tessa' }));
			const kira = owned(standInCreature({ name: 'Kira' }));
			const effect = shiftWith({ creatureChoice: 'list', creatures: [ref(owl), ref(rat)] });
			const card = cardFor(effect, [tessa, kira]);

			await applyEffectFromCard(card, applyNode({ formCreature: ref(rat) }));

			expect(currentActorTransform(tessa)?.name).toBe('Rat');
			expect(currentActorTransform(kira)?.name).toBe('Rat');
		});

		it('uses the one creature of the list that can be found when the card has no choice', async () => {
			const tessa = owned(standInCreature({ name: 'Tessa' }));
			const gone = { uuid: 'Actor.gone', name: 'Gone', img: '' };
			const effect = shiftWith({ creatureChoice: 'list', creatures: [gone, ref(rat)] });

			await applyEffectFromCard(cardFor(effect, [tessa]), applyNode());

			expect(currentActorTransform(tessa)?.name).toBe('Rat');
		});

		it('changes nothing and says why when the card has no choice from two creatures', async () => {
			const tessa = owned(standInCreature({ name: 'Tessa' }));
			const card = cardFor(shiftWith({ creatureChoice: 'list', creatures: [ref(owl), ref(rat)] }), [
				tessa,
			]);

			expect(await applyEffectFromCard(card, applyNode())).toEqual([]);
			expect(currentActorTransform(tessa)).toBeNull();
			expect(addEvents).toHaveBeenCalledWith(card, [
				expect.objectContaining({
					text: {
						key: 'NIMBLE.chat.applyEffect.notOn.noCreatureChosen',
						data: { names: 'Tessa' },
					},
				}),
			]);
		});

		it('changes nothing and says why when no creature of the list can be found', async () => {
			const tessa = owned(standInCreature({ name: 'Tessa' }));
			const gone = { uuid: 'Actor.gone', name: 'Gone', img: '' };
			const card = cardFor(shiftWith({ creatureChoice: 'list', creatures: [gone] }), [tessa]);

			expect(await applyEffectFromCard(card, applyNode())).toEqual([]);
			expect(currentActorTransform(tessa)).toBeNull();
			expect(addEvents).toHaveBeenCalledWith(card, [
				expect.objectContaining({
					text: {
						key: 'NIMBLE.chat.applyEffect.notOn.creatureNotFound',
						data: { names: 'Tessa' },
					},
				}),
			]);
		});

		it('with None, gives the image, the size and the abilities, and keeps every number', async () => {
			const tessa = owned(
				standInCreature({
					name: 'Tessa',
					system: { attributes: { hp: { value: 12, max: 20, temp: 0 } } },
				}),
			);
			const gore = { name: 'Gore', type: 'monsterFeature', system: {} };
			const effect = shiftWith({
				creatureChoice: 'none',
				creature: null,
				none: { img: 'icons/fearsome.webp', size: 'large' },
				moreAbilities: [gore],
			});

			const applied = await applyEffectFromCard(cardFor(effect, [tessa]), applyNode());

			expect(applied).toEqual([
				expect.objectContaining({ actorName: 'Tessa', form: 'Beastshift' }),
			]);
			expect(currentActorTransform(tessa)).toMatchObject({
				name: 'Beastshift',
				numbers: { hp: 'keep' },
			});
			expect(tessa.img).toBe('icons/fearsome.webp');
			expect(tessa.size()).toBe('large');
			expect(
				(tessa.effects[0] as unknown as { system: { form: { tokenSize: object } } }).system.form
					.tokenSize,
			).toEqual({ width: 2, height: 2, depth: 1 });
			expect(tessa.tokenLook()).toMatchObject({ texture: { src: 'icons/fearsome.webp' } });
			expect(tessa.items.map(({ name }) => name)).toEqual(['Gore']);
			expect(tessa.source.system.attributes.hp).toMatchObject({ value: 12, max: 20 });
		});
	});

	describe('with features to choose', () => {
		const thickHide = {
			uuid: 'Item.thick-hide',
			toObject: () => ({
				_id: 'hide',
				name: 'Thick Hide',
				type: 'object',
				folder: 'f1',
				system: { objectType: 'armor' },
			}),
		};
		const effectOf = (id: string, transfer: boolean) => ({
			_id: id,
			name: id,
			type: 'nimble',
			transfer,
			flags: {},
			system: { changes: [] },
		});
		/** A boon of Tessa with an effect that is always on and one that is not. */
		const boon = (name: string, system: object = {}) => {
			const id = name.toLowerCase();
			const data = {
				_id: id,
				name,
				type: 'feature',
				system: { group: 'chimeric-boon', ...system },
				effects: [effectOf(`${id}-always`, true), effectOf(`${id}-chosen`, false)],
			};
			return { ...data, id, uuid: `Actor.Tessa.Item.${id}`, toObject: () => structuredClone(data) };
		};
		const choosing = (features: object, chosen: string[], settings: object = {}) => {
			const effect = beastshift();
			const data = effect.toObject();
			Object.assign(data.system.transformation, settings, {
				features: { from: 'group', group: 'chimeric-boon', items: [], count: 1, ...features },
			});
			return { effect: { ...effect, toObject: () => structuredClone(data) }, chosen };
		};
		const tessaWith = (...boons: ReturnType<typeof boon>[]) => {
			const tessa = owned(standInCreature({ name: 'Tessa' }));
			tessa.items.push(...(boons as never[]));
			return tessa;
		};
		const use = (
			tessa: ReturnType<typeof tessaWith>,
			{ effect, chosen }: ReturnType<typeof choosing>,
			user: object = tessa,
		) => applyEffectFromCard(cardFor(effect, [tessa], user), applyNode({ formFeatures: chosen }));
		const effectNames = (tessa: ReturnType<typeof tessaWith>) =>
			tessa.effects.map(({ name }) => name);

		beforeEach(() => {
			vi.stubGlobal(
				'fromUuid',
				vi.fn(
					async (uuid: string) => ({ [owl.uuid]: owl, [thickHide.uuid]: thickHide })[uuid] ?? null,
				),
			);
		});

		it('puts the effects of each chosen feature that are not always on, once, as parts of the Form', async () => {
			const winged = boon('Winged');
			const tessa = tessaWith(winged, boon('Climber'));

			await use(tessa, choosing({}, [winged.uuid, winged.uuid]));

			const formId = currentActorTransform(tessa)?.effectId;
			expect(effectNames(tessa)).toEqual(['Beastshift', 'winged-chosen']);
			expect(tessa.effects[1]).toMatchObject({
				origin: winged.uuid,
				flags: { [SYSTEM_ID]: { form: formId } },
			});
		});

		it('takes them away when the Form ends, and the features stay', async () => {
			const winged = boon('Winged');
			const tessa = tessaWith(winged);
			await use(tessa, choosing({}, [winged.uuid]));

			await finishEnds(tessa as never, currentActorTransform(tessa)?.effectId);

			expect(effectNames(tessa)).toEqual([]);
			expect(tessa.items.map(({ name }) => name)).toEqual(['Winged']);
		});

		it('leaves out a chosen feature that is gone or Unusable when the Form starts, and the rest works', async () => {
			const winged = boon('Winged', { featureType: 'boon' });
			const climber = boon('Climber');
			const tessa = tessaWith(winged, climber);

			await use(
				tessa,
				choosing({}, [winged.uuid, climber.uuid, 'Actor.Tessa.Item.gone'], {
					keep: { classFeatures: false },
				}),
			);

			expect(effectNames(tessa)).toEqual(['Beastshift', 'winged-chosen']);
		});

		it('adds each chosen item of a list as an item of the Form, which goes at the end', async () => {
			const tessa = tessaWith();

			await use(
				tessa,
				choosing(
					{
						from: 'list',
						group: '',
						items: [{ uuid: thickHide.uuid, name: 'Thick Hide', img: null }],
					},
					[thickHide.uuid],
				),
			);

			const formId = currentActorTransform(tessa)?.effectId;
			expect(tessa.items).toEqual([
				expect.objectContaining({
					name: 'Thick Hide',
					type: 'object',
					flags: { [SYSTEM_ID]: { form: formId } },
				}),
			]);
			expect(tessa.items[0]).not.toHaveProperty('folder');
			await finishEnds(tessa as never, formId);
			expect(tessa.items).toEqual([]);
		});

		it('adds two chosen items of a list, each with its own id', async () => {
			const nose = {
				...thickHide,
				uuid: 'Item.keen-nose',
				toObject: () => ({ ...thickHide.toObject(), name: 'Keen Nose' }),
			};
			vi.stubGlobal(
				'fromUuid',
				vi.fn(
					async (uuid: string) =>
						({ [owl.uuid]: owl, [thickHide.uuid]: thickHide, [nose.uuid]: nose })[uuid] ?? null,
				),
			);
			const tessa = tessaWith();
			const ref = (item: { uuid: string }) => ({ uuid: item.uuid, name: '', img: null });

			await use(
				tessa,
				choosing({ from: 'list', group: '', items: [ref(thickHide), ref(nose)], count: 2 }, [
					thickHide.uuid,
					nose.uuid,
				]),
			);

			expect(tessa.items.map(({ name }) => name)).toEqual(['Thick Hide', 'Keen Nose']);
			expect(new Set(tessa.items.map(({ id }) => id)).size).toBe(2);
		});

		it('gives nothing from a feature group to a creature other than the user', async () => {
			const winged = boon('Winged');
			const tessa = tessaWith(winged);
			const druid = owned(standInCreature({ name: 'Druid' }));

			await use(tessa, choosing({}, [winged.uuid]), druid);

			expect(effectNames(tessa)).toEqual(['Beastshift']);
		});

		it('gives nothing from a feature that is only known', async () => {
			const tessa = tessaWith(boon('Winged'));

			await use(tessa, choosing({}, []));

			expect(effectNames(tessa)).toEqual(['Beastshift']);
		});
	});

	it('a rule that applies the effect records no target that did not transform', async () => {
		const card = cardFor(beastshift(), []);

		await recordAppliedEffects(card, 'node1', [
			{ effectUuid: '', actorName: 'Worg', refused: 'alreadyTransformed' },
		]);

		expect(card.update).not.toHaveBeenCalled();
	});
});
