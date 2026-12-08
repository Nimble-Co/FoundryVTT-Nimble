import { describe, expect, it } from 'vitest';
import { createItemRule, type PredicateStub } from '../../../../tests/fixtures/rules.js';
import { MaxWoundsRule } from '../maxWounds.js';

describe('MaxWoundsRule', () => {
	describe('schema', () => {
		it('defines the expected fields', () => {
			const schema = MaxWoundsRule.defineSchema();
			expect(schema).toHaveProperty('type');
			expect(schema).toHaveProperty('value');
		});
	});

	describe('class metadata', () => {
		it('exposes the picker group and i18n description key', () => {
			expect(MaxWoundsRule.group).toBe('bonuses');
			expect(MaxWoundsRule.description).toBe('NIMBLE.rules.maxWounds.description');
		});
	});

	describe('prePrepareData predicate gating', () => {
		function createRule(actor: object, predicate?: PredicateStub) {
			return createItemRule(MaxWoundsRule, 'maxWounds', { value: '2' }, actor, { predicate });
		}

		function createMockActor() {
			return {
				system: { attributes: { wounds: { bonus: 0 } } },
				getRollData: () => ({}),
				getDomain: () => [],
			};
		}

		it('applies the bonus when the predicate passes', () => {
			const actor = createMockActor();
			createRule(actor).prePrepareData();

			expect(actor.system.attributes.wounds.bonus).toBe(2);
		});

		it('does nothing when the predicate fails', () => {
			const actor = createMockActor();
			createRule(actor, { size: 1, test: () => false }).prePrepareData();

			expect(actor.system.attributes.wounds.bonus).toBe(0);
		});
	});
});
