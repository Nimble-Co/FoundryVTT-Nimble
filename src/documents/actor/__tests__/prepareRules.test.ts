import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { ACTOR_TRANSFORM_PART_FLAG } from '#utils/actorTransformation/actorTransformPart.js';
import { UNUSABLE_REASON } from '#utils/actorTransformation/unusableReason.js';
import { NOTHING_KEPT, wolfForm } from '../../../../tests/fixtures/actorTransformation.js';
import type { ActorTransformNumberChoices } from '../../../models/activeEffect/nimbleEffectChoices.js';
import { NimbleBaseActor } from '../base.svelte.js';

interface RuleStub {
	id: string;
	type?: string;
	disabled: boolean;
	priority: number;
}

const rule = (id: string, priority = 1, disabled = false): RuleStub => ({ id, disabled, priority });

/** A rule whose id is its type. */
const ruleOfType = (type: string): RuleStub => ({ id: type, type, disabled: false, priority: 1 });

const rulesOf = (...rules: RuleStub[]) => new Map(rules.map((r) => [r.id, r]));

function effect(rules: RuleStub[], modifiesActor = true) {
	return { rules: rulesOf(...rules), modifiesActor };
}

const core = Object.getPrototypeOf(NimbleBaseActor.prototype) as {
	applyActiveEffects?: (phase: string) => void;
};

/** Core's `applyActiveEffects` reads which item effects are on. */
let coreSaw: unknown[] = [];

beforeEach(() => {
	coreSaw = [];
	core.applyActiveEffects = function (this: { items: { unusable?: unknown }[] }) {
		coreSaw = this.items.map((item) => item.unusable);
	};
});

afterEach(() => {
	delete core.applyActiveEffects;
});

/** As data preparation: the initial phase of the effects, then the rules. */
function prepareActor(items: object[], effects: object[], ownEffects: object[] = []) {
	const actor = Object.assign(Object.create(NimbleBaseActor.prototype), {
		items: Object.assign([...items], { contents: items }),
		effects: ownEffects,
		*allApplicableEffects() {
			yield* effects;
		},
	}) as { applyActiveEffects(phase: string): void; prepareRules(): RuleStub[] };
	actor.applyActiveEffects('initial');
	return actor;
}

function prepareRules(items: object[], effects: object[], ownEffects: object[] = []): string[] {
	return prepareActor(items, effects, ownEffects)
		.prepareRules()
		.map((r) => r.id);
}

describe('prepareRules', () => {
	it('reads the rules of the items and of the effects that change the actor', () => {
		const ids = prepareRules(
			[{ rules: rulesOf(rule('item-rule')) }],
			[effect([rule('effect-rule')])],
		);

		expect(ids).toEqual(['item-rule', 'effect-rule']);
	});

	it('skips an effect that does not change the actor now', () => {
		const ids = prepareRules([], [effect([rule('off')], false), effect([rule('on')])]);

		expect(ids).toEqual(['on']);
	});

	it('skips an effect with no rules, such as a core base effect', () => {
		const ids = prepareRules([], [{ modifiesActor: true }]);

		expect(ids).toEqual([]);
	});

	it('drops disabled rules and sorts all rules by priority', () => {
		const ids = prepareRules(
			[{ rules: rulesOf(rule('late', 5), rule('off', 1, true)) }],
			[effect([rule('early', 0)])],
		);

		expect(ids).toEqual(['early', 'late']);
	});

	it('skips the rules of an item of a Form that is not on', () => {
		const bite = {
			rules: rulesOf(rule('bite')),
			flags: { [SYSTEM_ID]: { [ACTOR_TRANSFORM_PART_FLAG]: 'owl' } },
		};
		const owl = { id: 'owl', active: true, system: { form: { creature: { name: 'Owl' } } } };

		expect(prepareRules([bite], [], [owl])).toEqual(['bite']);
		expect(prepareRules([bite], [], [{ ...owl, active: false }])).toEqual([]);
		expect(prepareRules([bite], [])).toEqual([]);
	});

	it('marks each item Unusable, or not, before core applies the effects of the initial phase', () => {
		const dagger = {
			id: 'dagger',
			type: 'object',
			system: { objectType: 'weapon' },
			rules: rulesOf(),
		};
		const mage = { id: 'mage', type: 'class', system: {}, rules: rulesOf() };

		prepareActor([dagger, mage], [], [wolfForm(NOTHING_KEPT)]);

		expect(coreSaw).toEqual([UNUSABLE_REASON, null]);
	});

	describe('in a Form', () => {
		const ALL_FROM_ACTOR_TRANSFORM = {
			hp: 'form',
			armor: 'form',
			saves: 'form',
			speeds: 'form',
			defenses: 'form',
		} as const;

		/** A Form that keeps no group of items, and the actor's numbers in `numbers` only. */
		const actorTransformKeeping = (numbers: Partial<ActorTransformNumberChoices>) =>
			wolfForm(NOTHING_KEPT, { ...ALL_FROM_ACTOR_TRANSFORM, ...numbers });

		const plusThreeArmor = {
			id: 'chainmail',
			type: 'object',
			system: { objectType: 'armor' },
			rules: rulesOf(ruleOfType('armorClass'), ruleOfType('damageBonus')),
		};

		const lithe = {
			id: 'lithe',
			type: 'feature',
			system: { featureType: 'ancestry' },
			rules: rulesOf(ruleOfType('initiativeRollMode'), ruleOfType('speedBonus')),
		};

		it('keeps the armor rule of an Unusable armor only while the Form keeps the armor', () => {
			expect(
				prepareRules([plusThreeArmor], [], [actorTransformKeeping({ armor: 'keep' })]),
			).toEqual(['armorClass']);
			expect(prepareRules([plusThreeArmor], [], [actorTransformKeeping({})])).toEqual([]);
			expect(prepareRules([plusThreeArmor], [])).toEqual(['armorClass', 'damageBonus']);
		});

		it('turns off the Initiative advantage of an Unusable Lithe and keeps its Speed with Keep or Use higher', () => {
			expect(prepareRules([lithe], [], [actorTransformKeeping({ speeds: 'keep' })])).toEqual([
				'speedBonus',
			]);
			expect(prepareRules([lithe], [], [actorTransformKeeping({ speeds: 'higher' })])).toEqual([
				'speedBonus',
			]);
			expect(prepareRules([lithe], [], [actorTransformKeeping({})])).toEqual([]);
		});

		it('keeps the rules of each kept number', () => {
			const item = {
				id: 'relic',
				type: 'object',
				system: { objectType: 'misc' },
				rules: rulesOf(
					ruleOfType('maxHpBonus'),
					ruleOfType('savingThrowBonus'),
					ruleOfType('savingThrowRollMode'),
					ruleOfType('grantMovement'),
					ruleOfType('damageReduction'),
					ruleOfType('conditionImmunity'),
				),
			};
			const all = {
				hp: 'keep',
				armor: 'keep',
				saves: 'keep',
				speeds: 'keep',
				defenses: 'keep',
			} as const;

			expect(prepareRules([item], [], [actorTransformKeeping(all)])).toEqual([
				'maxHpBonus',
				'savingThrowBonus',
				'savingThrowRollMode',
				'grantMovement',
				'damageReduction',
			]);
		});

		it("keeps the rules of the numbers that are always the actor's own", () => {
			const boon = {
				id: 'boon',
				type: 'boon',
				system: {},
				rules: rulesOf(
					ruleOfType('abilityBonus'),
					ruleOfType('skillBonus'),
					ruleOfType('maxWounds'),
					ruleOfType('maxHitDice'),
					ruleOfType('incrementHitDice'),
					ruleOfType('initiativeBonus'),
				),
			};

			expect(prepareRules([boon], [], [actorTransformKeeping({})])).toEqual([
				'abilityBonus',
				'skillBonus',
				'maxWounds',
				'maxHitDice',
				'incrementHitDice',
			]);
		});

		it('keeps the rules that shape the pools of an Unusable item, so no charge is lost', () => {
			const staff = {
				id: 'staff',
				type: 'object',
				system: { objectType: 'weapon' },
				rules: rulesOf(
					ruleOfType('chargePool'),
					ruleOfType('dicePool'),
					ruleOfType('poolMaxBonus'),
					ruleOfType('modifyPool'),
					ruleOfType('damageBonus'),
				),
			};

			expect(prepareRules([staff], [], [actorTransformKeeping({})])).toEqual([
				'chargePool',
				'dicePool',
				'poolMaxBonus',
				'modifyPool',
			]);
		});

		it('keeps all rules of a kept item, and of a class', () => {
			const tough = {
				id: 'tough',
				type: 'boon',
				system: {},
				rules: rulesOf(ruleOfType('damageBonus')),
			};
			const mage = {
				id: 'mage',
				type: 'class',
				system: {},
				rules: rulesOf(ruleOfType('actionCost')),
			};
			const form = wolfForm({ ...NOTHING_KEPT, boons: true }, ALL_FROM_ACTOR_TRANSFORM);

			expect(prepareRules([tough, mage], [], [form])).toEqual(['damageBonus', 'actionCost']);
		});
	});
});
