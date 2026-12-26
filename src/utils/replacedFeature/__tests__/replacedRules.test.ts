import { describe, expect, it } from 'vitest';
import { rulesThatRun } from '../../actorTransformation/rulesThatRun.js';

const rules = [{ type: 'wouldDropToZero' }, { type: 'chargePool' }, { type: 'grantActivation' }];

describe('the rules of a replaced feature', () => {
	it('run only the pool rules, so the feature gives no window or offer', () => {
		const item = { type: 'feature', system: {}, replacedBy: 'Storm Bash' };

		expect(rulesThatRun({}, item as never, rules)).toEqual([{ type: 'chargePool' }]);
	});

	it('all run again when nothing replaces the feature', () => {
		const item = { type: 'feature', system: {}, replacedBy: null };

		expect(rulesThatRun({}, item as never, rules)).toEqual(rules);
	});
});
