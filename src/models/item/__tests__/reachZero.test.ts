import { describe, expect, it } from 'vitest';
import chatDataModels from '../../chat/chatDataModels.js';
import { activation } from '../common.js';

type Field = { min?: number; fields: Record<string, Field> };

describe('Reach 0', () => {
	it('an item stores a distance of 0, and no less', () => {
		const targets = (activation().activation as unknown as Field).fields.targets;

		expect(targets.fields.distance.min).toBe(0);
	});

	it('a feature card stores an attack distance of 0, and no less', () => {
		const schema = chatDataModels.feature.defineSchema() as unknown as Record<string, Field>;

		expect(schema.attackDistance.min).toBe(0);
	});
});
