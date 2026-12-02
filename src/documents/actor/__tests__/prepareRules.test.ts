import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { FORM_PART_FLAG } from '#utils/transformation/formPart.js';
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

function prepareRules(items: object[], effects: object[], ownEffects: object[] = []): string[] {
	const stub = {
		items: { contents: items },
		effects: ownEffects,
		*allApplicableEffects() {
			yield* effects;
		},
	};
	const prepare = (
		NimbleBaseActor.prototype as unknown as { prepareRules(this: unknown): RuleStub[] }
	).prepareRules;
	return prepare.call(stub).map((r) => r.id);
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
			flags: { [SYSTEM_ID]: { [FORM_PART_FLAG]: 'owl' } },
		};
		const owl = { id: 'owl', active: true, system: { form: { creature: { name: 'Owl' } } } };

		expect(prepareRules([bite], [], [owl])).toEqual(['bite']);
		expect(prepareRules([bite], [], [{ ...owl, active: false }])).toEqual([]);
		expect(prepareRules([bite], [])).toEqual([]);
	});

	describe('in a Form', () => {
		/** The effect of a Form that keeps the actor's numbers in `numbers`, and no group of items. */
		const formKeeping = (numbers: Record<string, string>) => ({
			id: 'wolf',
			active: true,
			system: {
				form: {
					creature: { name: 'Wolf' },
					numbers: {
						hp: 'form',
						armor: 'form',
						saves: 'form',
						speeds: 'form',
						defenses: 'form',
						...numbers,
					},
					keep: {
						groups: {
							classFeatures: false,
							spells: false,
							ancestry: false,
							boons: false,
							weapons: false,
							unarmedStrike: false,
							armor: false,
							otherItems: false,
							monsterAbilities: false,
						},
						items: {},
					},
				},
			},
		});

		const plusThreeArmor = {
			id: 'chainmail',
			type: 'object',
			system: { objectType: 'armor' },
			rules: rulesOf(ruleOfType('armorClass'), ruleOfType('skillBonus')),
		};

		const lithe = {
			id: 'lithe',
			type: 'feature',
			system: { featureType: 'ancestry' },
			rules: rulesOf(ruleOfType('initiativeRollMode'), ruleOfType('speedBonus')),
		};

		it('keeps the armor rule of an Unusable armor only while the Form keeps the armor', () => {
			expect(prepareRules([plusThreeArmor], [], [formKeeping({ armor: 'keep' })])).toEqual([
				'armorClass',
			]);
			expect(prepareRules([plusThreeArmor], [], [formKeeping({})])).toEqual([]);
			expect(prepareRules([plusThreeArmor], [])).toEqual(['armorClass', 'skillBonus']);
		});

		it('turns off the Initiative advantage of an Unusable Lithe and keeps its Speed with Keep or Use higher', () => {
			expect(prepareRules([lithe], [], [formKeeping({ speeds: 'keep' })])).toEqual(['speedBonus']);
			expect(prepareRules([lithe], [], [formKeeping({ speeds: 'higher' })])).toEqual([
				'speedBonus',
			]);
			expect(prepareRules([lithe], [], [formKeeping({})])).toEqual([]);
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
			const all = { hp: 'keep', armor: 'keep', saves: 'keep', speeds: 'keep', defenses: 'keep' };

			expect(prepareRules([item], [], [formKeeping(all)])).toEqual([
				'maxHpBonus',
				'savingThrowBonus',
				'savingThrowRollMode',
				'grantMovement',
				'damageReduction',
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

			expect(prepareRules([staff], [], [formKeeping({})])).toEqual([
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
				rules: rulesOf(ruleOfType('skillBonus')),
			};
			const mage = {
				id: 'mage',
				type: 'class',
				system: {},
				rules: rulesOf(ruleOfType('maxWounds')),
			};
			const form = formKeeping({});
			form.system.form.keep.groups.boons = true;

			expect(prepareRules([tough, mage], [], [form])).toEqual(['skillBonus', 'maxWounds']);
		});
	});
});
