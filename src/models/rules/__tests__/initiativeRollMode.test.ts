import { describe, expect, it } from 'vitest';
import { createItemRule, type PredicateStub } from '../../../../tests/fixtures/rules.js';
import { InitiativeRollModeRule } from '../initiativeRollMode.js';

interface MockActor {
	system: { attributes: { initiative: { defaultRollMode?: number } } };
	getDomain: () => string[];
}

function createRule(
	config: { value: number; mode?: 'set' | 'adjust'; predicate?: PredicateStub },
	actor: MockActor,
	isEmbedded = true,
) {
	return createItemRule(
		InitiativeRollModeRule,
		'initiativeRollMode',
		{ value: config.value, mode: config.mode ?? 'adjust' },
		actor,
		{ isEmbedded, predicate: config.predicate },
	);
}

describe('InitiativeRollModeRule', () => {
	describe('afterPrepareData', () => {
		it('applies the roll mode when the predicate passes', () => {
			const actor: MockActor = {
				system: { attributes: { initiative: { defaultRollMode: 0 } } },
				getDomain: () => [],
			};
			createRule({ value: 1 }, actor).afterPrepareData();

			expect(actor.system.attributes.initiative.defaultRollMode).toBe(1);
		});

		it('does nothing when the predicate fails', () => {
			const actor: MockActor = {
				system: { attributes: { initiative: { defaultRollMode: 0 } } },
				getDomain: () => [],
			};
			createRule({ value: 1, predicate: { size: 1, test: () => false } }, actor).afterPrepareData();

			expect(actor.system.attributes.initiative.defaultRollMode).toBe(0);
		});
	});

	describe('schema', () => {
		it('defines the expected fields', () => {
			const schema = InitiativeRollModeRule.defineSchema();
			expect(schema).toHaveProperty('type');
			expect(schema).toHaveProperty('value');
			expect(schema).toHaveProperty('mode');
		});

		it('declares the closed mode choice set', () => {
			const schema = InitiativeRollModeRule.defineSchema();
			const mode = schema.mode as unknown as { choices: string[] };
			expect(mode.choices).toEqual(['set', 'adjust']);
		});
	});

	describe('class metadata', () => {
		it('exposes the picker group and i18n description key', () => {
			expect(InitiativeRollModeRule.group).toBe('bonuses');
			expect(InitiativeRollModeRule.description).toBe(
				'NIMBLE.rules.initiativeRollMode.description',
			);
		});
	});
});
