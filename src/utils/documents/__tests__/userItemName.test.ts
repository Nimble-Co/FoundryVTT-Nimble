import { describe, expect, it } from 'vitest';
import { setUserIsGm, unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.ts';
import { userItemName } from '../userItemName.ts';

describe('userItemName', () => {
	it('gives a player the unidentified name of an unidentified object', () => {
		setUserIsGm(false);

		expect(userItemName(unidentifiedRing())).toBe('Plain Ring');
	});

	it('gives the GM the real name', () => {
		setUserIsGm(true);

		expect(userItemName(unidentifiedRing())).toBe('Ring of Flight');
	});

	it('takes the GM flag from the caller', () => {
		setUserIsGm(true);

		expect(userItemName(unidentifiedRing(), false)).toBe('Plain Ring');
	});
});
