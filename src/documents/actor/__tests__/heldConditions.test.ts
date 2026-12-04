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
	alsoWhenHeld?: boolean;
	isOnActor?: boolean;
	parentDocument?: unknown;
	test: () => boolean;
}

interface ActorStub {
	name: string;
	statuses: Set<string>;
	system: {
		attributes: { hp: { value: number; max: number } };
		heldConditions?: Set<string>;
		conditionImmunitiesHeld?: Set<string>;
	};
	tags: Set<string>;
	rules: RuleStub[];
	getDomain(): Set<string>;
	getTargetDomain(): Set<string>;
	getActiveTokens(): unknown[];
}

function immunity(conditions: string[], alsoWhenHeld: boolean, test = () => true): RuleStub {
	return {
		id: 'immunity',
		type: 'conditionImmunity',
		conditions,
		alsoWhenHeld,
		isOnActor: true,
		test,
	};
}

function prepare(statuses: string[], rules: RuleStub[]): ActorStub {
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
	};
	const proto = NimbleBaseActor.prototype as unknown as {
		_populateDerivedTags(this: ActorStub): void;
		_holdConditions(this: ActorStub): void;
	};
	proto._populateDerivedTags.call(actor);
	proto._holdConditions.call(actor);
	return actor;
}

describe('a condition held by Condition Immunity', () => {
	it('keeps its tags when the rule does not hold it (the rule as before)', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], false)]);

		expect(actor.tags.has('self:blinded')).toBe(true);
		expect(actor.tags.has('target:blinded')).toBe(true);
		expect(actor.system.heldConditions?.size ?? 0).toBe(0);
	});

	it('gives no tags and no roll modes for or against the creature when the rule holds it', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], true)]);

		expect(actor.tags.has('self:blinded')).toBe(false);
		expect(actor.tags.has('target:blinded')).toBe(false);
		expect([...(actor.system.heldConditions ?? [])]).toEqual(['blinded']);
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

	it('holds the Hampered that only held conditions set, not one a working condition sets', () => {
		const held = prepare(['grappled', 'hampered'], [immunity(['grappled'], true)]);
		expect(held.tags.has('self:hampered')).toBe(false);
		expect(held.system.heldConditions?.has('hampered')).toBe(true);

		const prone = prepare(['grappled', 'prone', 'hampered'], [immunity(['grappled'], true)]);
		expect(prone.tags.has('self:hampered')).toBe(true);
	});

	it("leaves out the held condition's own rules and keeps the other rules", () => {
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

	it('holds nothing when the rule does not apply now', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], true, () => false)]);
		expect(actor.tags.has('self:blinded')).toBe(true);
	});

	it('never holds a state the system sets', () => {
		const actor = prepare(['dying', 'concentration'], [immunity(['dying', 'concentration'], true)]);
		expect(actor.tags.has('self:dying')).toBe(true);
		expect(actor.tags.has('self:concentrating')).toBe(true);
		expect(actor.system.heldConditions?.size).toBe(0);
	});

	it('works again at the next prepare when the immunity ends', () => {
		const actor = prepare(['blinded'], [immunity(['blinded'], true)]);
		actor.rules = [];
		actor.tags = new Set();
		const proto = NimbleBaseActor.prototype as unknown as {
			_populateDerivedTags(this: ActorStub): void;
			_holdConditions(this: ActorStub): void;
		};
		proto._populateDerivedTags.call(actor);
		proto._holdConditions.call(actor);

		expect(actor.tags.has('self:blinded')).toBe(true);
		expect(actor.system.heldConditions?.size).toBe(0);
	});

	it("makes the creature's tokens apply Blinded again when the hold starts and when it ends", async () => {
		const applied: Array<[string, boolean]> = [];
		const actor = prepare(['blinded'], []);
		const token = {
			document: { hasStatusEffect: (id: string) => !actor.system.heldConditions?.has(id) },
			_onApplyStatusEffect: (id: string, active: boolean) => applied.push([id, active]),
		};
		actor.getActiveTokens = () => [token];
		const again = (rules: RuleStub[]) => {
			actor.rules = rules;
			actor.tags = new Set();
			const proto = NimbleBaseActor.prototype as unknown as {
				_populateDerivedTags(this: ActorStub): void;
				_holdConditions(this: ActorStub): void;
			};
			proto._populateDerivedTags.call(actor);
			proto._holdConditions.call(actor);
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
});
