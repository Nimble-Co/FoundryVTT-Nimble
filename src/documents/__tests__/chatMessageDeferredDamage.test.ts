import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type InlineUseFixture, inlineUseFixture } from '../../../tests/fixtures/inlineUse.js';
import { inlineUseOfClass } from '../../../tests/fixtures/nimbleInlineUse.js';
import { DamageRoll } from '../../dice/DamageRoll.js';
import { NimbleChatMessage } from '../chatMessage.js';

/**
 * Coverage of the card's Roll Damage button: the damage a trap-style spell
 * posts unrolled, rolled later from the card and written back onto the node.
 * Only the dice and the persistence boundary (`message.update`) are stubbed.
 */

const globals = globalThis as unknown as Record<string, unknown>;

/** The shared Roll mock DamageRoll is built on in tests. */
const RollMockPrototype = Object.getPrototypeOf(DamageRoll.prototype) as {
	toJSON(): Record<string, unknown>;
};

type EvaluableRoll = DamageRoll & { evaluateSync(): void; total: number };

/**
 * Resolve the formula the way the shared Roll mock does, and report the outcome
 * a test asked for. The mock never runs `_evaluate`, which is where the real
 * class decides crit and miss, so an outcome has to be stated rather than
 * rolled. Every other assertion here reads the real class's own work: the
 * rewritten formula, the serialized fields, the options it was handed.
 */
function stubEvaluate(outcome: { isCritical?: boolean; isMiss?: boolean } = {}) {
	vi.spyOn(DamageRoll.prototype, 'evaluate').mockImplementation(async function evaluate(
		this: EvaluableRoll,
	) {
		this.evaluateSync();
		if (outcome.isCritical !== undefined) this.isCritical = outcome.isCritical;
		if (outcome.isMiss !== undefined) this.isMiss = outcome.isMiss;
		return this as never;
	});
}

/** The options the card handed the DamageRoll it built, or undefined. */
function rolledWithOptions(): Record<string, unknown> | undefined {
	const constructed = vi.mocked(DamageRoll.prototype.evaluate).mock.instances[0] as
		| DamageRoll
		| undefined;
	return constructed?.options as Record<string, unknown> | undefined;
}

type MockedMessage = NimbleChatMessage & { update: ReturnType<typeof vi.fn> };

function deferredDamageNode(overrides: Record<string, unknown> = {}) {
	return {
		id: 'trap-damage',
		type: 'damage',
		damageType: 'necrotic',
		formula: '3d12',
		deferredRoll: true,
		canCrit: true,
		canMiss: true,
		parentNode: null,
		parentContext: null,
		...overrides,
	};
}

function createMessage(
	nodes: Array<Record<string, unknown>> = [deferredDamageNode()],
	flags: Record<string, unknown> = {},
) {
	const message = new NimbleChatMessage({
		type: 'spell',
		flags: { nimble: flags },
		author: { id: 'caster-user' },
		speaker: { actor: 'actor-shadowmancer' },
		system: {
			targets: ['Scene.scene.Token.victim'],
			isCritical: false,
			isMiss: false,
			activation: { effects: nodes, targets: { count: 1 } },
		},
	} as unknown as ChatMessage.CreateData) as MockedMessage;

	message.update = vi.fn().mockResolvedValue(undefined);
	(message as unknown as { _source: { rolls: string[] } })._source = { rolls: [] };
	return message;
}

/** What the card wrote back to the node, or undefined if it wrote nothing. */
function patchedNode(message: MockedMessage, nodeId = 'trap-damage') {
	const payload = message.update.mock.calls[0]?.[0] as
		| { system: { activation: { effects: Array<{ id: string; roll?: { total: number } }> } } }
		| undefined;
	return payload?.system.activation.effects.find((effect) => effect.id === nodeId);
}

beforeEach(() => {
	vi.clearAllMocks();

	// The mock's `toJSON` omits `class`, which is the card's "this roll is real"
	// signal and the guard a second click trips on.
	vi.spyOn(RollMockPrototype, 'toJSON').mockImplementation(function toJSON(this: EvaluableRoll) {
		return { class: this.constructor.name, formula: this.formula, total: this.total };
	});
	stubEvaluate();

	(globals.game as { user: { isGM: boolean; id: string } }).user = {
		isGM: false,
		id: 'caster-user',
	};
	(globals.game as { actors: unknown }).actors = {
		get: vi.fn(() => ({ getRollData: () => ({ level: 5 }) })),
	};
	(globals.game as { dice3d?: unknown }).dice3d = undefined;
	globals.fromUuidSync = vi.fn(() => null);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('rollDeferredDamage', () => {
	it('rolls the node own formula and writes the result onto it', async () => {
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		expect(patchedNode(message)?.roll).toMatchObject({
			class: 'DamageRoll',
			originalFormula: '3d12',
		});
	});

	it('resolves the formula against the casting actor roll data', async () => {
		// `@level` is 5 on the stubbed speaker, so a formula the card resolved
		// without the actor's data would total 2 instead of 7.
		const message = createMessage([deferredDamageNode({ formula: '2 + @level' })]);

		await message.rollDeferredDamage('trap-damage');

		expect(patchedNode(message)?.roll).toMatchObject({ total: 7 });
	});

	it("resolves the formula against an unlinked token's own actor", async () => {
		const game = globals.game as { scenes?: unknown };
		const savedScenes = game.scenes;
		const onToken = { getRollData: () => ({ level: 9 }) };
		game.scenes = new Map([['scene', { tokens: new Map([['trap', { actor: onToken }]]) }]]);
		const message = createMessage([deferredDamageNode({ formula: '2 + @level' })]);
		Object.assign(message, {
			speaker: { scene: 'scene', token: 'trap', actor: 'actor-shadowmancer' },
		});

		try {
			await message.rollDeferredDamage('trap-damage');
		} finally {
			game.scenes = savedScenes;
		}

		expect(patchedNode(message)?.roll).toMatchObject({ total: 11 });
	});

	it('rolls zero rather than throwing when the node carries no formula', async () => {
		const message = createMessage([deferredDamageNode({ formula: '' })]);

		await message.rollDeferredDamage('trap-damage');

		expect(patchedNode(message)?.roll).toMatchObject({ formula: '0', total: 0 });
	});

	it('still rolls when the speaker actor is gone, just without roll data', async () => {
		(globals.game as { actors: { get: ReturnType<typeof vi.fn> } }).actors.get = vi.fn(() => null);
		const message = createMessage([deferredDamageNode({ formula: '2 + @level' })]);

		await message.rollDeferredDamage('trap-damage');

		// `@level` resolves to 0 with no actor, per the shared Roll mock.
		expect(patchedNode(message)?.roll).toMatchObject({ total: 2 });
	});

	it('appends the roll to the message rolls source', async () => {
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as { rolls: string[] };
		expect(payload.rolls).toHaveLength(1);
		expect(JSON.parse(payload.rolls[0])).toMatchObject({
			class: 'DamageRoll',
			originalFormula: '3d12',
		});
	});

	it('replaces the card existing damage roll rather than leaving two behind', async () => {
		const message = createMessage();
		(message as unknown as { _source: { rolls: string[] } })._source = {
			rolls: [JSON.stringify({ class: 'DamageRoll', formula: '1d6', total: 4 })],
		};

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as { rolls: string[] };
		expect(payload.rolls).toHaveLength(1);
		expect(JSON.parse(payload.rolls[0])).toMatchObject({ originalFormula: '3d12' });
	});

	it('rolls damage that can crit and can miss, per the node flags', async () => {
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		expect(rolledWithOptions()).toMatchObject({ canCrit: true, canMiss: true });
	});

	it('splits off a primary die so the trap can crit, like any other attack', async () => {
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		// The class rewrites the formula it was given: an exploding primary die
		// plus the remainder. `3d12` coming back unrewritten would mean the roll
		// never treated the damage as an attack.
		expect(patchedNode(message)?.roll).toMatchObject({
			formula: '1d12x + 2d12',
			originalFormula: '3d12',
		});
	});

	it('forwards a node that opts out of crits and misses', async () => {
		const message = createMessage([deferredDamageNode({ canCrit: false, canMiss: false })]);

		await message.rollDeferredDamage('trap-damage');

		expect(rolledWithOptions()).toMatchObject({ canCrit: false, canMiss: false });
	});

	it('lets a node that states neither flag crit and miss', async () => {
		const node = deferredDamageNode();
		delete (node as Record<string, unknown>).canCrit;
		delete (node as Record<string, unknown>).canMiss;
		const message = createMessage([node]);

		await message.rollDeferredDamage('trap-damage');

		expect(rolledWithOptions()).toMatchObject({ canCrit: true, canMiss: true });
	});

	it('restates the card outcome from the deferred roll, since the activation had none', async () => {
		stubEvaluate({ isCritical: false, isMiss: true });
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as {
			system: { isCritical: boolean; isMiss: boolean };
		};
		expect(payload.system).toMatchObject({ isCritical: false, isMiss: true });
	});

	it('clears the rerolls of the earlier action on the card', async () => {
		const message = createMessage();
		(message.system as unknown as Record<string, unknown>).rerolls = [{ entryId: 'earlier' }];

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as { system: { rerolls: unknown[] } };
		expect(payload.system.rerolls).toEqual([]);
	});

	it('keeps the reroll history of the primary roll when a later damage node is rolled', async () => {
		const message = createMessage([
			{
				id: 'blade-damage',
				type: 'damage',
				parentNode: null,
				parentContext: null,
				roll: { class: 'DamageRoll', formula: '1d6', total: 4 },
			},
			deferredDamageNode(),
		]);
		(message.system as unknown as Record<string, unknown>).rerolls = [{ entryId: 'earlier' }];

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as { system: Record<string, unknown> };
		expect(payload.system).not.toHaveProperty('rerolls');
	});

	it('reads a crit off the deferred roll onto the card', async () => {
		stubEvaluate({ isCritical: true, isMiss: false });
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as { system: { isCritical: boolean } };
		expect(payload.system.isCritical).toBe(true);
	});

	it('drops an open Movement Offer the rolled miss no longer makes', async () => {
		stubEvaluate({ isCritical: false, isMiss: true });
		const push = {
			id: 'push',
			type: 'move',
			kind: 'forced',
			recipient: 'targets',
			distance: '2',
			distanceBySize: {},
			ignoreDifficultTerrain: false,
			direction: 'away',
		};
		const message = createMessage([deferredDamageNode({ on: { hit: [push] } })]);
		(message.system as unknown as { movementOffers: unknown[] }).movementOffers = [
			{
				id: 'push.victim',
				nodeId: 'push',
				tokenUuid: 'Scene.scene.Token.victim',
				name: 'Victim',
				kind: 'forced',
				spaces: 2,
				ignoreDifficultTerrain: true,
				state: 'open',
				usedBy: null,
				movedSpaces: null,
				stopped: false,
				conditional: false,
			},
		];

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as { system: { movementOffers: unknown[] } };
		expect(payload.system.movementOffers).toEqual([]);
	});

	it('writes booleans to the card even when the roll reports no outcome', async () => {
		const message = createMessage([deferredDamageNode({ canCrit: false, canMiss: false })]);

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as {
			system: { isCritical: unknown; isMiss: unknown };
		};
		expect(payload.system).toMatchObject({ isCritical: false, isMiss: false });
	});

	it('throws the dice for Dice So Nice, which never saw the message being created', async () => {
		const showForRoll = vi.fn().mockResolvedValue(true);
		(globals.game as { dice3d?: unknown }).dice3d = { showForRoll };
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		expect(showForRoll).toHaveBeenCalledTimes(1);
		expect(showForRoll.mock.calls[0][0]).toMatchObject({ originalFormula: '3d12' });
	});

	it('writes the result only after the dice land', async () => {
		const showForRoll = vi.fn().mockResolvedValue(true);
		(globals.game as { dice3d?: unknown }).dice3d = { showForRoll };
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		expect(showForRoll.mock.invocationCallOrder[0]).toBeLessThan(
			message.update.mock.invocationCallOrder[0],
		);
	});

	it('tells Dice So Nice not to throw the added roll a second time', async () => {
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		expect(message.update.mock.calls[0][0]).toMatchObject({ 'flags.dice-so-nice.skip': true });
	});

	it('does not throw dice for a click that rolled nothing', async () => {
		const showForRoll = vi.fn().mockResolvedValue(true);
		(globals.game as { dice3d?: unknown }).dice3d = { showForRoll };
		const message = createMessage([deferredDamageNode({ deferredRoll: false })]);

		await message.rollDeferredDamage('trap-damage');

		expect(showForRoll).not.toHaveBeenCalled();
	});

	it('refuses a card that is not an activation card', async () => {
		const message = createMessage();
		(message as unknown as { type: string }).type = 'skillCheck';

		await message.rollDeferredDamage('trap-damage');

		expect(message.canRollDeferredDamage()).toBe(false);
		expect(message.update).not.toHaveBeenCalled();
	});

	it('lets the GM roll a card they did not author', async () => {
		(globals.game as { user: { isGM: boolean; id: string } }).user = {
			isGM: true,
			id: 'gm-user',
		};
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		expect(message.update).toHaveBeenCalled();
	});

	it('refuses a user who is neither the author nor a GM', async () => {
		(globals.game as { user: { isGM: boolean; id: string } }).user = {
			isGM: false,
			id: 'bystander-user',
		};
		const message = createMessage();

		await message.rollDeferredDamage('trap-damage');

		expect(message.update).not.toHaveBeenCalled();
	});

	it('refuses a node that already carries a roll, so a second click cannot reroll it', async () => {
		const message = createMessage([
			deferredDamageNode({ roll: { class: 'Roll', formula: '3d12', total: 9 } }),
		]);

		await message.rollDeferredDamage('trap-damage');

		expect(message.update).not.toHaveBeenCalled();
	});

	it('refuses a damage node that was never deferred', async () => {
		const message = createMessage([deferredDamageNode({ deferredRoll: false })]);

		await message.rollDeferredDamage('trap-damage');

		expect(message.update).not.toHaveBeenCalled();
	});

	it('leaves the rest of the card untouched', async () => {
		const concentration = {
			id: 'concentration-node',
			type: 'condition',
			condition: 'concentration',
			parentNode: null,
			parentContext: null,
		};
		const message = createMessage([concentration, deferredDamageNode()]);

		await message.rollDeferredDamage('trap-damage');

		const payload = message.update.mock.calls[0][0] as {
			system: { activation: { effects: Array<Record<string, unknown>> } };
		};
		expect(payload.system.activation.effects).toHaveLength(2);
		expect(payload.system.activation.effects[0]).toMatchObject({
			type: 'condition',
			condition: 'concentration',
		});
	});

	describe('reroll entries', () => {
		/** The caster has a reroll for their own attacks. */
		function casterWithReroll() {
			const rule = {
				type: 'reroll',
				id: 'reroll-1',
				label: '',
				parentDocument: { name: 'Second Chance', uuid: 'Item.chance' },
				outcome: 'always',
				automatic: false,
				rollUseCost: {
					chargePoolIdentifier: '',
					chargeCost: 1,
					manaCost: 0,
					woundCost: 0,
					heroicReaction: '',
				},
				offersUseOn: vi.fn((context: { side: string }) => context.side === 'roller'),
			};
			(globals.game as { actors: unknown }).actors = {
				get: vi.fn(() => ({
					uuid: 'Actor.shadowmancer',
					rules: [rule],
					getRollData: () => ({ level: 5 }),
				})),
			};
		}

		function writtenEntries(message: MockedMessage) {
			const payload = message.update.mock.calls[0]?.[0] as {
				system: { incomingReactions?: Array<Record<string, unknown>> };
			};
			return payload.system.incomingReactions;
		}

		it('gives the rolled damage the reroll buttons its rules allow, as a roll made at once', async () => {
			casterWithReroll();
			const message = createMessage();

			await message.rollDeferredDamage('trap-damage');

			expect(writtenEntries(message)).toEqual([
				expect.objectContaining({
					kind: 'reroll',
					side: 'roller',
					actorUuid: 'Actor.shadowmancer',
					itemUuid: 'Item.chance',
					used: false,
				}),
			]);
		});

		it('gives none to an area activation, which cannot crit or miss', async () => {
			casterWithReroll();
			const message = createMessage();
			Object.assign(
				(message.system as unknown as { activation: Record<string, unknown> }).activation,
				{ acquireTargetsFromTemplate: true, template: { shape: 'circle' } },
			);

			await message.rollDeferredDamage('trap-damage');

			expect(writtenEntries(message)).toBeUndefined();
		});

		it('gives none when the card already has a primary damage roll', async () => {
			casterWithReroll();
			const message = createMessage([
				{
					id: 'blade-damage',
					type: 'damage',
					parentNode: null,
					parentContext: null,
					roll: { class: 'DamageRoll', formula: '1d6', total: 4 },
				},
				deferredDamageNode(),
			]);

			await message.rollDeferredDamage('trap-damage');

			expect(writtenEntries(message)).toBeUndefined();
		});
	});

	describe('charge refills follow the rolled outcome', () => {
		const HIT_GAVE_ONE = [{ poolId: 'actor:focus', trigger: 'onHit', change: 1 }];
		const cardFlags = () => ({
			itemUuid: 'Item.blade',
			chargeRecoveryGiven: foundry.utils.deepClone(HIT_GAVE_ONE),
		});

		/**
		 * The caster's Focus pool, which a hit refills by 1. Item use already
		 * gave that refill: the pool holds 1 after it.
		 */
		function casterWithHitPool(reroll: Record<string, unknown> | null = null) {
			const recoveries = [{ trigger: 'onHit', mode: 'add', value: '1' }];
			const caster: Record<string, unknown> = {
				uuid: 'Actor.shadowmancer',
				type: 'character',
				rules: reroll ? [reroll] : [],
				getRollData: () => ({ level: 5 }),
				getDomain: () => new Set<string>(),
				testUserPermission: () => true,
				update: vi.fn(async (changes: Record<string, unknown>) => {
					for (const [path, value] of Object.entries(changes)) {
						foundry.utils.setProperty(caster, path, value);
					}
				}),
			};
			const blade = {
				id: 'blade',
				name: 'Blade',
				actor: caster,
				rules: new Map([
					[
						'0',
						{
							type: 'chargePool',
							id: 'pool-rule',
							identifier: 'focus',
							scope: 'actor',
							max: '3',
							initial: 'max',
							recoveries,
						},
					],
				]),
				flags: {},
				update: vi.fn(async () => ({})),
			};
			Object.assign(caster, {
				flags: {
					nimble: {
						chargePools: {
							'actor:focus': {
								id: 'actor:focus',
								identifier: 'focus',
								scope: 'actor',
								sourceItemId: 'blade',
								sourceItemName: 'Blade',
								label: 'Focus',
								current: 1,
								max: 3,
								seeded: true,
								recoveries,
							},
						},
					},
				},
				items: { contents: [blade], get: () => blade },
			});
			(globals.game as { actors: unknown }).actors = { get: vi.fn(() => caster) };
			const byUuid: Record<string, unknown> = {
				'Item.blade': blade,
				'Actor.shadowmancer': caster,
				'Item.chance': { rules: new Map(reroll ? [['reroll-1', reroll]] : []) },
			};
			globals.fromUuidSync = vi.fn((uuid: string) => byUuid[uuid] ?? null);
			return {
				focus: () =>
					foundry.utils.getProperty(caster, 'flags.nimble.chargePools.actor:focus.current'),
			};
		}

		/** The card takes its own writes, so a later step reads them. */
		function writesApply(message: MockedMessage) {
			message.update.mockImplementation(async (changes: Record<string, unknown>) => {
				const { system, rolls, ...paths } = changes as {
					system?: Record<string, unknown>;
					rolls?: string[];
				};
				if (system) Object.assign(message.system as object, system);
				if (rolls) (message as unknown as { _source: { rolls: string[] } })._source.rolls = rolls;
				for (const [path, value] of Object.entries(paths)) {
					foundry.utils.setProperty(message, path, value);
				}
			});
		}

		const given = (message: MockedMessage) =>
			foundry.utils.getProperty(message, 'flags.nimble.chargeRecoveryGiven');

		it('takes the hit refill back when the rolled damage misses', async () => {
			const pool = casterWithHitPool();
			stubEvaluate({ isMiss: true, isCritical: false });
			const message = createMessage([deferredDamageNode()], cardFlags());
			writesApply(message);

			await message.rollDeferredDamage('trap-damage');

			expect(pool.focus()).toBe(0);
			expect(given(message)).toEqual([]);
		});

		it('keeps the hit refill when the rolled damage hits', async () => {
			const pool = casterWithHitPool();
			stubEvaluate({ isMiss: false, isCritical: false });
			const message = createMessage([deferredDamageNode()], cardFlags());
			writesApply(message);

			await message.rollDeferredDamage('trap-damage');

			expect(pool.focus()).toBe(1);
			expect(given(message)).toEqual(HIT_GAVE_ONE);
			expect(message.update).toHaveBeenCalledTimes(1);
		});

		it('gives the hit refill once when a missed roll is rerolled into a hit', async () => {
			const reroll = {
				type: 'reroll',
				id: 'reroll-1',
				disabled: false,
				label: '',
				parentDocument: { name: 'Second Chance', uuid: 'Item.chance' },
				outcome: 'always',
				automatic: false,
				discardedCritTriggers: false,
				rollUseCost: {
					chargePoolIdentifier: '',
					chargeCost: 1,
					manaCost: 0,
					woundCost: 0,
					heroicReaction: '',
				},
				offersUseOn: vi.fn((context: { side: string }) => context.side === 'roller'),
				rerollChanges: () => ({ rollModeChange: 0, primaryDieBonus: 0, extraDamage: '' }),
			};
			const pool = casterWithHitPool(reroll);
			stubEvaluate({ isMiss: true, isCritical: false });
			const message = createMessage([deferredDamageNode()], cardFlags());
			writesApply(message);

			await message.rollDeferredDamage('trap-damage');
			const entry = (message.system as unknown as { incomingReactions: Array<{ id: string }> })
				.incomingReactions[0];
			vi.mocked(DamageRoll.prototype.evaluate).mockRestore();
			stubEvaluate({ isMiss: false, isCritical: false });
			(globals.game as { user: unknown }).user = { isGM: true, id: 'gm-user' };
			(globals.game as { users: unknown }).users = {
				get: vi.fn((id: string) => ({ isGM: id === 'gm-user', id })),
			};
			await message.cardRerolls.resolveRerollReaction(entry.id, 'gm-user');

			expect(pool.focus()).toBe(1);
			expect(given(message)).toEqual(HIT_GAVE_ONE);
		});
	});
});

describe('on an Inline Use', () => {
	let fixture: InlineUseFixture;

	afterEach(() => fixture?.restore());

	it('writes the rolled damage into the use on its host card', async () => {
		fixture = inlineUseFixture({
			type: 'spell',
			author: { id: 'caster-user' },
			speaker: { actor: 'actor-shadowmancer' },
			system: {
				targets: ['Scene.scene.Token.victim'],
				isCritical: false,
				isMiss: false,
				activation: { effects: [deferredDamageNode()], targets: { count: 1 } },
			},
		});
		const use = inlineUseOfClass<NimbleChatMessage>(fixture, NimbleChatMessage);
		(use as unknown as { _source: { rolls: string[] } })._source = { rolls: [] };

		await use.rollDeferredDamage('trap-damage');

		const stored = fixture.stored();
		expect(stored.rolls).toHaveLength(1);
		expect(JSON.parse(stored.rolls[0])).toMatchObject({ class: 'DamageRoll' });
		expect(stored.system.activation.effects[0].roll).toMatchObject({ class: 'DamageRoll' });
		expect(fixture.host).not.toHaveProperty('rolls');
	});
});
