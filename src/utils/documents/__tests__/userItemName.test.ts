import { afterEach, describe, expect, it } from 'vitest';
import { userItemName } from '../userItemName.ts';

const user = game.user as unknown as { isGM?: boolean };
const ring = {
	name: 'Ring of Flight',
	type: 'object',
	system: { identified: false, unidentifiedName: 'Plain Ring' },
};

afterEach(() => {
	delete user.isGM;
});

describe('userItemName', () => {
	it('gives a player the unidentified name of an unidentified object', () => {
		user.isGM = false;

		expect(userItemName(ring)).toBe('Plain Ring');
	});

	it('gives the GM the real name', () => {
		user.isGM = true;

		expect(userItemName(ring)).toBe('Ring of Flight');
	});
});
