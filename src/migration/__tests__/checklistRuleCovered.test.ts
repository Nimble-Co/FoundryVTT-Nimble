import { describe, expect, it } from 'vitest';
import { isRuleCovered } from '../ChecklistMigrationBase.js';

describe('a checklist migration and a Situational Roll Mode on Escape or Assess', () => {
	it.each(['escape', 'assess'])('counts a held %s rule as the one it would add', (checkType) => {
		const held = [{ id: 'held', type: 'situationalRollMode', checkType, value: 1 }];
		const wanted = { id: 'wanted', type: 'situationalRollMode', checkType, value: 1 };

		expect(isRuleCovered(held as never, wanted as never)).toBe(true);
	});
});
