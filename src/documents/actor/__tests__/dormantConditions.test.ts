import { beforeAll, describe, expect, it } from 'vitest';
import { conditionRollModes } from '../../../utils/rolls/conditionRollModes.js';
import { NimbleBaseActor } from '../base.svelte.js';

beforeAll(() => {
	const gameStub = globalThis as { game?: { settings?: { settings?: Map<string, unknown> } } };
	if (gameStub.game && !gameStub.game.settings) {
		gameStub.game.settings = { settings: new Map() };
	}
});

interface RuleStub {
	id: string;
	type: string;
	conditions?: string[];
	alsoWhenOn?: boolean;
	isOnActor?: boolean;
	parentDocument?: unknown;
	test: () => boolean;
}

interface ActorStub {
	name: string;
	statuses: Set<string>;
	system: {
		attributes: { hp: { value: number; max: number } };
		dormantConditions?: Set<string>;
		dormantImmunities?: Set<string>;
	};
	tags: Set<string>;
	rules: RuleStub[];
	getDomain(): Set<string>;
	getTargetDomain(): Set<string>;
	getActiveTokens(): unknown[];
	appliedEffects: EffectStub[];
}

interface EffectStub {
	statuses: Set<string>;
	origin?: string | null;
}

function immunity(conditions: string[], alsoWhenOn: boolean, test = () => true): RuleStub {
	return {
		id: 'immunity',
		type: 'conditionImmunity',
		conditions,
		alsoWhenOn,
		isOnActor: true,
		test,
	};
}

/** One effect for each status, as the Token HUD makes them, unless the test gives the effects. */
function prepare(statuses: string[], rules: RuleStub[], effects?: EffectStub[]): ActorStub {
	const actor: ActorStub = {
		name: 'Wolf',
		statuses: new Set(statuses),
		system: { attributes: { hp: { value: 10, max: 10 } } },
		tags: new Set(),
		rules,
		getDomain() {
			return this.tags;
		},
		getTargetDomain() {
			return this.tags;
		},
		getActiveTokens: () => [],
		appliedEffects:
			effects ?? statuses.map((status) => ({ statuses: new Set([status]), origin: null })),
	};
	const proto = NimbleBaseActor.prototype as unknown as {
		_populateDerivedTags(this: ActorStub): void;
		_makeConditionsDormant(this: ActorStub): void;
	};
	proto._populateDerivedTags.call(actor);
	proto._makeConditionsDormant.call(actor);
	return actor;
}

describe('a condition that Condition Immunity makes dormant', () => {
	it('keeps its tags when the rule does not make it dormant (the rule as before)', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], false)]);

		expect(actor.tags.has('self:blinded')).toBe(true);
		expect(actor.tags.has('target:blinded')).toBe(true);
		expect(actor.system.dormantConditions?.size ?? 0).toBe(0);
	});

	it('gives no tags and no roll modes for or against the creature when the rule makes it dormant', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], true)]);

		expect(actor.tags.has('self:blinded')).toBe(false);
		expect(actor.tags.has('target:blinded')).toBe(false);
		expect([...(actor.system.dormantConditions ?? [])]).toEqual(['blinded']);
		expect(conditionRollModes({ kind: 'attack', roller: actor as never, target: null })).toEqual(
			[],
		);
		expect(conditionRollModes({ kind: 'attack', roller: null, target: actor as never })).toEqual(
			[],
		);
	});

	it('takes away the conditions it counts as, unless a working condition gives them too', () => {
		const grappled = prepare(['grappled'], [immunity(['grappled'], true)]);
		expect(grappled.tags.has('self:restrained')).toBe(false);

		const stunned = prepare(['stunned', 'paralyzed'], [immunity(['stunned'], true)]);
		expect(stunned.tags.has('self:stunned')).toBe(false);
		expect(stunned.tags.has('self:incapacitated')).toBe(true);
	});

	it('makes the Hampered dormant that only dormant conditions set, not one a working condition sets', () => {
		const dormant = prepare(['grappled', 'hampered'], [immunity(['grappled'], true)]);
		expect(dormant.tags.has('self:hampered')).toBe(false);
		expect(dormant.system.dormantConditions?.has('hampered')).toBe(true);

		const prone = prepare(['grappled', 'prone', 'hampered'], [immunity(['grappled'], true)]);
		expect(prone.tags.has('self:hampered')).toBe(true);
	});

	it("leaves out the dormant condition's own rules and keeps the other rules", () => {
		const swallowed = { statuses: new Set(['swallowed']) };
		const own: RuleStub = {
			id: 'swallowedDamage',
			type: 'turnDamage',
			parentDocument: swallowed,
			test: () => true,
		};
		const other: RuleStub = {
			id: 'extraRule',
			type: 'turnDamage',
			parentDocument: swallowed,
			test: () => true,
		};
		const rule = immunity(['swallowed'], true);
		const actor = prepare(['swallowed'], [rule, own, other]);

		expect(actor.rules).toEqual([rule, other]);
	});

	it('makes nothing dormant when the rule does not apply now', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], true, () => false)]);
		expect(actor.tags.has('self:blinded')).toBe(true);
	});

	it('never makes a state dormant the system sets', () => {
		const actor = prepare(['dying', 'concentration'], [immunity(['dying', 'concentration'], true)]);
		expect(actor.tags.has('self:dying')).toBe(true);
		expect(actor.tags.has('self:concentrating')).toBe(true);
		expect(actor.system.dormantConditions?.size).toBe(0);
	});

	it('works again at the next prepare when the immunity ends', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], true)]);
		actor.rules = [];
		actor.tags = new Set();
		const proto = NimbleBaseActor.prototype as unknown as {
			_populateDerivedTags(this: ActorStub): void;
			_makeConditionsDormant(this: ActorStub): void;
		};
		proto._populateDerivedTags.call(actor);
		proto._makeConditionsDormant.call(actor);

		expect(actor.tags.has('self:blinded')).toBe(true);
		expect(actor.system.dormantConditions?.size).toBe(0);
	});

	it("makes the creature's tokens apply Blinded again when it becomes dormant and when it works again", async () => {
		const applied: Array<[string, boolean]> = [];
		const actor = prepare(['blinded'], []);
		const token = {
			document: { hasStatusEffect: (id: string) => !actor.system.dormantConditions?.has(id) },
			_onApplyStatusEffect: (id: string, active: boolean) => applied.push([id, active]),
		};
		actor.getActiveTokens = () => [token];
		const again = (rules: RuleStub[]) => {
			actor.rules = rules;
			actor.tags = new Set();
			const proto = NimbleBaseActor.prototype as unknown as {
				_populateDerivedTags(this: ActorStub): void;
				_makeConditionsDormant(this: ActorStub): void;
			};
			proto._populateDerivedTags.call(actor);
			proto._makeConditionsDormant.call(actor);
		};

		again([immunity(['blinded'], true)]);
		await Promise.resolve();
		again([]);
		await Promise.resolve();
		again([]);
		await Promise.resolve();

		expect(applied).toEqual([
			['blinded', false],
			['blinded', true],
		]);
	});

	it('makes the Incapacitated that a dormant Petrified brings dormant too', () => {
		const petrified = { statuses: new Set(['petrified', 'incapacitated']), origin: null };
		const actor = prepare(
			['petrified', 'incapacitated'],
			[immunity(['petrified'], true)],
			[petrified],
		);

		expect(actor.tags.has('target:incapacitated')).toBe(false);

		const stunned = { statuses: new Set(['incapacitated']), origin: 'Actor.x.Item.y' };
		const both = prepare(
			['petrified', 'incapacitated'],
			[immunity(['petrified'], true)],
			[petrified, stunned],
		);
		expect(both.tags.has('target:incapacitated')).toBe(true);
	});

	it('keeps a Hampered that a spell gave, and every Hampered with Linked Conditions off', () => {
		const grappled = { statuses: new Set(['grappled']), origin: null };
		const spell = { statuses: new Set(['hampered']), origin: 'Actor.caster.Item.spell' };
		const actor = prepare(
			['grappled', 'hampered'],
			[immunity(['grappled'], true)],
			[grappled, spell],
		);
		expect(actor.tags.has('self:hampered')).toBe(true);

		const settings = (globalThis as unknown as { game: { settings: { get?: unknown } } }).game
			.settings;
		settings.get = () => false;
		try {
			const off = prepare(['grappled', 'hampered'], [immunity(['grappled'], true)]);
			expect(off.tags.has('self:hampered')).toBe(true);
		} finally {
			delete settings.get;
		}
	});
});
