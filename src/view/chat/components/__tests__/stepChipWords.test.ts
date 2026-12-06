import { describe, expect, it } from 'vitest';
import { chipWords } from '../stepChips.ts';

describe('chipWords', () => {
	it('joins the parts as sentences with one full stop between them', () => {
		expect(chipWords(['Move for free: Can move up to 2 spaces.', 'Tessa: Moved.', null, ''])).toBe(
			'Move for free: Can move up to 2 spaces. Tessa: Moved',
		);
	});
});
