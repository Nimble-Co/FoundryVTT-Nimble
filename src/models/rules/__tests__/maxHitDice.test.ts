import { describe, expect, it } from 'vitest';
import { createItemRule, type PredicateStub } from '../../../../tests/fixtures/rules.js';
import { MaxHitDiceRule } from '../maxHitDice.js';

describe('MaxHitDiceRule', () => {
	describe('schema', () => {
		it('defines the expected fields', () => {
			const schema = MaxHitDiceRule.defineSchema();
			expect(schema).toHaveProperty('type');
			expect(schema).toHaveProperty('value');
			expect(schema).toHaveProperty('dieSize');
		});
	});

	describe('class metadata', () => {
		it('exposes the picker group and i18n description key', () => {
			expect(MaxHitDiceRule.group).toBe('bonuses');
			expect(MaxHitDiceRule.description).toBe('NIMBLE.rules.maxHitDice.description');
		});
	});

	describe('prePrepareData predicate gating', () => {
		function createRule(actor: object, predicate?: PredicateStub) {
			return createItemRule(MaxHitDiceRule, 'maxHitDice', { value: '1', dieSize: 8 }, actor, {
				predicate,
			});
		}

		function createMockActor() {
			return {
				type: 'character',
				system: { attributes: { hitDice: {} as Record<string, { bonus?: number }> } },
				getRollData: () => ({}),
				getDomain: () => [],
			};
		}

		it('applies the bonus when the predicate passes', () => {
			const actor = createMockActor();
			createRule(actor).prePrepareData();

			expect(actor.system.attributes.hitDice['8']?.bonus).toBe(1);
		});

		it('does nothing when the predicate fails', () => {
			const actor = createMockActor();
			createRule(actor, { size: 1, test: () => false }).prePrepareData();

			expect(actor.system.attributes.hitDice['8']).toBeUndefined();
		});
	});
});
