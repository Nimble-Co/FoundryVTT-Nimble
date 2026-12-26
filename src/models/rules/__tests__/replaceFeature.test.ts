import { describe, expect, it } from 'vitest';
import { RULE_CLASSES } from '../../../config/ruleClasses.js';

describe('the Replace Feature rule type', () => {
	const Rule = RULE_CLASSES.replaceFeature;

	it('names the replaced feature by its identifier', () => {
		const fields = Rule.defineSchema() as Record<string, { initial?: unknown }>;

		expect(fields.feature?.initial).toBe('');
	});

	it('goes on a feature, never on an effect', () => {
		expect(Rule.itemTypes).toEqual(['feature']);
		expect(Rule.worksOnEffects).toBe(false);
	});
});
