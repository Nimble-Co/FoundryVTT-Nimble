import { describe, expect, it } from 'vitest';
import { allSteps, readItem } from '../../../../tests/fixtures/packContent.js';

const feature = readItem('packs/classFeatures/core/berserker/savage-arsenal/your-next.json');

describe("You're Next!", () => {
	it('is an action on one target', () => {
		expect(feature.system.activation.cost).toMatchObject({
			type: 'action',
			quantity: 1,
			isReaction: false,
		});
		expect(feature.system.activation.targets.count).toBe(1);
	});

	it('reminds the table of the Raging gate, the Might check, its DC and the flee', () => {
		const reminders = allSteps(feature).filter(
			(step) => step.type === 'note' && step.noteType === 'reminder',
		);
		expect(reminders).toHaveLength(1);
		const text = reminders[0]?.text as string;
		expect(text).toMatch(/While Raging/);
		expect(text).toMatch(/Might check/);
		expect(text).toMatch(/target's current HP/);
		expect(text).toMatch(/flees the battle/);
	});

	it('removes no creature, because the flee is the table call', () => {
		expect(feature.system.rules).toEqual([]);
		expect(allSteps(feature).map((step) => step.type)).toEqual(['note']);
	});
});
