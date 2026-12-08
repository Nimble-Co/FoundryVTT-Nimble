import { describe, expect, it } from 'vitest';
import { createItemRule, type PredicateStub } from '../../../../tests/fixtures/rules.js';
import { HealingPotionBonusRule } from '../healingPotionBonus.js';

describe('HealingPotionBonusRule', () => {
	describe('schema', () => {
		it('defines the expected fields', () => {
			const schema = HealingPotionBonusRule.defineSchema();
			expect(schema).toHaveProperty('type');
			expect(schema).toHaveProperty('value');
		});
	});

	describe('class metadata', () => {
		it('exposes the picker group and i18n description key', () => {
			expect(HealingPotionBonusRule.group).toBe('bonuses');
			expect(HealingPotionBonusRule.description).toBe(
				'NIMBLE.rules.healingPotionBonus.description',
			);
		});
	});

	describe('prePrepareData predicate gating', () => {
		function createRule(actor: object, predicate?: PredicateStub) {
			return createItemRule(HealingPotionBonusRule, 'healingPotionBonus', { value: '2' }, actor, {
				predicate,
			});
		}

		function createMockActor() {
			return {
				system: {} as { healingPotionBonus?: number },
				getRollData: () => ({}),
				getDomain: () => [],
			};
		}

		it('applies the bonus when the predicate passes', () => {
			const actor = createMockActor();
			createRule(actor).prePrepareData();

			expect(actor.system.healingPotionBonus).toBe(2);
		});

		it('does nothing when the predicate fails', () => {
			const actor = createMockActor();
			createRule(actor, { size: 1, test: () => false }).prePrepareData();

			expect(actor.system.healingPotionBonus).toBeUndefined();
		});
	});
});
