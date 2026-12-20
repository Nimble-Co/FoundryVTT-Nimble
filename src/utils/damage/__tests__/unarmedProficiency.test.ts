import { describe, expect, it } from 'vitest';
import { hasUnarmedProficiency } from '../attackUtils.js';

function actorWith(weapons: unknown) {
	return { system: { proficiencies: { weapons } } } as never;
}

describe('hasUnarmedProficiency', () => {
	it('reads the typed proficiency in any letter case and with outer spaces', () => {
		expect(hasUnarmedProficiency(actorWith(['Unarmed Strike']))).toBe(true);
		expect(hasUnarmedProficiency(actorWith(['unarmed strike']))).toBe(true);
		expect(hasUnarmedProficiency(actorWith([' UNARMED STRIKE ']))).toBe(true);
		expect(hasUnarmedProficiency(actorWith(new Set(['unarmed strike'])))).toBe(true);
	});

	it('is false with no matching proficiency', () => {
		expect(hasUnarmedProficiency(actorWith(['Longsword']))).toBe(false);
		expect(hasUnarmedProficiency(actorWith(undefined))).toBe(false);
	});
});
