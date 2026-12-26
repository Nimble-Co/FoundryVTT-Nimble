import { describe, expect, it } from 'vitest';
import { RULE_CLASSES } from '../../../config/ruleClasses.js';

describe('the Replace Feature Group rule type', () => {
	it('names the group a level-up option offers and the groups to offer in its place', () => {
		const fields = RULE_CLASSES.replaceFeatureGroup.defineSchema() as Record<
			string,
			{ initial?: unknown }
		>;
		const initial = (value: unknown) => (typeof value === 'function' ? value() : value);

		expect(initial(fields.group?.initial)).toBe('');
		expect(initial(fields.groups?.initial)).toEqual([]);
	});
});
