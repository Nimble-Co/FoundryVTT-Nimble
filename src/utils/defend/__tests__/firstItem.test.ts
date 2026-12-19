import { describe, expect, it } from 'vitest';
import { setUserIsGm, unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.js';
import { firstItemNote } from '../firstItem.js';

describe('firstItemNote', () => {
	const shield = { name: 'Shield', type: 'object' };

	it.each([
		{ user: 'a player', isGM: false, name: 'Plain Ring' },
		{ user: 'the GM', isGM: true, name: 'Ring of Flight' },
	])('names an unidentified object as $user sees it', ({ isGM, name }) => {
		setUserIsGm(isGM);
		const ring = unidentifiedRing();

		expect(firstItemNote([ring] as never)).toContain(name);
		expect(firstItemNote([shield, ring] as never)).toContain(`Shield, ${name}`);
	});
});
