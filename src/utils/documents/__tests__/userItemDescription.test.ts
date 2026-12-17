import { describe, expect, it } from 'vitest';
import { setUserIsGm, unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.ts';
import { userItemDescription } from '../userItemDescription.ts';

describe('userItemDescription', () => {
	it('gives a player the unidentified description of an unidentified object', () => {
		setUserIsGm(false);

		expect(userItemDescription(unidentifiedRing())).toBe('<p>A plain band.</p>');
	});

	it('never falls back to the real description when the unidentified one is empty', () => {
		setUserIsGm(false);
		const ring = unidentifiedRing();
		ring.system.description.unidentified = '';

		expect(userItemDescription(ring)).toBe('');
	});

	it('gives a player the real description of an identified object', () => {
		setUserIsGm(false);
		const ring = unidentifiedRing();
		ring.system.identified = true;

		expect(userItemDescription(ring)).toBe('<p>You can fly.</p>');
	});

	it('gives the GM the real description', () => {
		setUserIsGm(true);

		expect(userItemDescription(unidentifiedRing())).toBe('<p>You can fly.</p>');
	});
});
