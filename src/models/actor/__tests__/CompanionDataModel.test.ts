import { describe, expect, it } from 'vitest';
import actorDataModels from '../actorDataModels.js';
import { companionMaxHp, NimbleCompanionData } from '../CompanionDataModel.js';

type FieldLike = { fields?: Record<string, FieldLike>; initial?: unknown; min?: number };

const schema = () => NimbleCompanionData.defineSchema() as unknown as Record<string, FieldLike>;

describe('companion actor type', () => {
	it('is registered under the companion key', () => {
		expect(actorDataModels.companion).toBe(NimbleCompanionData);
	});

	it('keeps the stat block an NPC has', () => {
		const { attributes, savingThrows, attackSequence } = schema();

		expect(Object.keys(attributes.fields ?? {})).toEqual(
			expect.arrayContaining(['hp', 'armor', 'movement', 'sizeCategory', 'damageResistances']),
		);
		expect(savingThrows).toBeDefined();
		expect(attackSequence).toBeDefined();
	});

	it('adds the Wounds track that a monster does not have', () => {
		const wounds = schema().attributes.fields?.wounds;

		expect(wounds).toBeInstanceOf(foundry.data.fields.SchemaField);
		expect(Object.keys(wounds?.fields ?? {}).sort()).toEqual(['max', 'value']);
	});

	it('lets the Wounds track be typed in, because the rules give no formula for it', () => {
		const max = schema().attributes.fields?.wounds?.fields?.max;

		expect(max).toBeInstanceOf(foundry.data.fields.NumberField);
		expect(max).toMatchObject({ min: 1 });
	});

	it('levels like a monster, so a sidekick one level below its hero still reads', () => {
		const level = schema().details.fields?.level;

		expect(level).toBeInstanceOf(foundry.data.fields.StringField);
	});
});

describe('companionMaxHp', () => {
	it('multiplies the per-level hit points by the level, as the stat blocks print them', () => {
		// Grace, Lightbearer is printed 6/LVL.
		expect(companionMaxHp(6, '3', 0)).toBe(18);
		// Stabs is printed 5/LVL.
		expect(companionMaxHp(5, '4', 0)).toBe(20);
	});

	it('leaves a typed-in maximum alone when there is no per-level value', () => {
		expect(companionMaxHp(0, '5', 12)).toBe(12);
	});

	it('treats a companion with no readable level as level 1', () => {
		expect(companionMaxHp(6, 'unknown', 0)).toBe(6);
	});
});
