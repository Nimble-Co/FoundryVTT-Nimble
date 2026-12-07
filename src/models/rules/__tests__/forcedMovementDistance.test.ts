import { describe, expect, it } from 'vitest';
import { ForcedMovementDistanceRule } from '../forcedMovementDistance.js';

describe('ForcedMovementDistanceRule', () => {
	const schema = ForcedMovementDistanceRule.defineSchema();

	it('doubles in any mode by default', () => {
		expect((schema.multiplier as unknown as { initial: number }).initial).toBe(2);
		expect((schema.movementMode as unknown as { initial: string }).initial).toBe('any');
	});

	it("offers Any and core's movement modes that a player sets in the Token HUD", () => {
		const choices = (
			schema.movementMode as unknown as { choices: () => Record<string, string> }
		).choices();
		expect(Object.keys(choices)).toEqual([
			'any',
			'walk',
			'fly',
			'swim',
			'burrow',
			'climb',
			'crawl',
			'jump',
		]);
		expect(choices.fly).toBe('TOKEN.MOVEMENT.ACTIONS.fly.label');
	});
});
