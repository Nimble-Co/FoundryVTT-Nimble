import { describe, expect, it, vi } from 'vitest';
import { MoreFeaturesToChooseRule } from '../moreFeaturesToChoose.js';

/** The rule on a feature of a hero with 3 mana. `passes`: its condition passes. */
function ruleOf(data: Record<string, unknown>, { passes = true } = {}) {
	const rule = new MoreFeaturesToChooseRule({ type: 'moreFeaturesToChoose' } as never, {
		strict: false,
	});
	Object.assign(rule, {
		id: 'more',
		type: 'moreFeaturesToChoose',
		disabled: false,
		featureGroup: '',
		forms: [],
		amount: '1',
		...data,
	});
	const actor = { getRollData: () => ({ mana: 3 }) };
	Object.defineProperty(rule, 'parent', {
		get: () => ({ actor, isEmbedded: true, getDomain: () => new Set<string>() }),
		configurable: true,
	});
	vi.spyOn(rule as unknown as { test(): boolean }, 'test').mockReturnValue(passes);
	return rule;
}

const beast = { identifier: 'fearsome-beast', group: 'chimeric-boon' };

describe('More Features to Choose', () => {
	it('adds its number to a form that lets the player choose from its feature group', () => {
		expect(ruleOf({ featureGroup: ' chimeric-boon ' }).addedTo(beast)).toBe(1);
		expect(ruleOf({ featureGroup: 'combat-tactics' }).addedTo(beast)).toBe(0);
	});

	it('adds its number to the forms that it names by the identifier of their item', () => {
		const rule = ruleOf({ forms: [' fearsome-beast ', 'owl-shape'], amount: '2' });

		expect(rule.addedTo({ identifier: 'fearsome-beast', group: '' })).toBe(2);
		expect(rule.addedTo({ identifier: 'wolf-shape', group: '' })).toBe(0);
	});

	it('names no form with a blank group or with no forms', () => {
		expect(ruleOf({}).addedTo({ identifier: '', group: '' })).toBe(0);
	});

	it("reads a formula with the hero's data, as a whole number", () => {
		expect(ruleOf({ featureGroup: 'chimeric-boon', amount: '@mana / 2' }).addedTo(beast)).toBe(1);
	});

	it('adds nothing when its condition does not pass, or its number is not a number', () => {
		expect(ruleOf({ featureGroup: 'chimeric-boon' }, { passes: false }).addedTo(beast)).toBe(0);
		expect(ruleOf({ featureGroup: 'chimeric-boon', amount: 'lots' }).addedTo(beast)).toBe(0);
	});
});
