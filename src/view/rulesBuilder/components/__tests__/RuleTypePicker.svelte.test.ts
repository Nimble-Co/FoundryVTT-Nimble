import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRuleTypePickerState } from '../RuleTypePicker.svelte.js';

const nimble = CONFIG.NIMBLE as unknown as Record<string, unknown>;
let saved: Record<string, unknown>;

beforeEach(() => {
	saved = { ruleDataModels: nimble.ruleDataModels, ruleTypes: nimble.ruleTypes };
	nimble.ruleDataModels = {
		note: { group: 'notes', description: 'Note', worksOnEffects: true },
		grantItem: { group: 'grants', description: 'Grant', worksOnEffects: false },
		heal: { group: 'bonuses', description: 'Heal', itemTypes: ['feature', 'background'] },
		heldRoll: { group: 'bonuses', description: 'Held Roll', worksOnItems: false },
	};
	nimble.ruleTypes = { note: 'Note', grantItem: 'Grant Item', heal: 'Heal', heldRoll: 'Held Roll' };
});

afterEach(() => {
	Object.assign(nimble, saved);
});

const labels = (forEffect?: boolean) =>
	createRuleTypePickerState(
		forEffect === undefined ? undefined : () => forEffect,
	).groupedEntries.flatMap(({ entries }) => entries.map((entry) => entry.label));

describe('createRuleTypePickerState', () => {
	it('offers every rule type for an item, but not one that works only on an effect', () => {
		expect(labels().sort()).toEqual(['Grant Item', 'Heal', 'Note']);
	});

	it('hides the rule types that work only on an item, for an effect; a type with no flag stays', () => {
		expect(labels(true).sort()).toEqual(['Heal', 'Held Roll', 'Note']);
	});

	it('offers a rule type that declares its item types, so the picker is not filtered by item type', () => {
		expect(labels(false)).toContain('Heal');
	});

	it('hides a rule type that works only on an effect when the picker is for an item', () => {
		expect(labels(false)).not.toContain('Held Roll');
	});
});
