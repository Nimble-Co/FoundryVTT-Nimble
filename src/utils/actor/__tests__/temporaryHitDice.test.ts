import { describe, expect, it } from 'vitest';
import {
	adjustTemporaryHitDice,
	endTemporaryHitDice,
	endTemporaryHitDiceUpdates,
	setHitDiceCurrent,
	spendHitDice,
} from '../temporaryHitDice.js';

describe('Temporary Hit Dice', () => {
	it('a grant adds to the current and to the temporary count, also above the maximum', () => {
		expect(adjustTemporaryHitDice({ current: 5, temporary: 0 }, 2)).toEqual({
			current: 7,
			temporary: 2,
		});
	});

	it('a second grant adds to what is left', () => {
		expect(adjustTemporaryHitDice({ current: 6, temporary: 1 }, 3)).toEqual({
			current: 9,
			temporary: 4,
		});
	});

	it('taking back a grant removes only temporary dice', () => {
		expect(adjustTemporaryHitDice({ current: 4, temporary: 1 }, -3)).toEqual({
			current: 3,
			temporary: 0,
		});
	});

	it('a spend uses temporary dice first', () => {
		expect(spendHitDice({ current: 7, temporary: 2 }, 3)).toEqual({ current: 4, temporary: 0 });
		expect(spendHitDice({ current: 7, temporary: 2 }, 1)).toEqual({ current: 6, temporary: 1 });
	});

	it('a spend never goes below 0', () => {
		expect(spendHitDice({ current: 2, temporary: 0 }, 5)).toEqual({ current: 0, temporary: 0 });
	});

	it('an edit down counts as a spend', () => {
		expect(setHitDiceCurrent({ current: 7, temporary: 2 }, 6, 5)).toEqual({
			current: 6,
			temporary: 1,
		});
	});

	it('an edit up keeps the temporary dice and stops at the maximum plus them', () => {
		expect(setHitDiceCurrent({ current: 3, temporary: 1 }, 9, 5)).toEqual({
			current: 6,
			temporary: 1,
		});
	});

	it('the end of the encounter removes the unspent temporary dice', () => {
		expect(endTemporaryHitDice({ current: 6, temporary: 2 })).toEqual({
			current: 4,
			temporary: 0,
		});
	});

	it('the end of the encounter does not touch permanent dice when the temporary ones are spent', () => {
		expect(endTemporaryHitDice({ current: 3, temporary: 0 })).toEqual({
			current: 3,
			temporary: 0,
		});
	});

	it('the end of the encounter writes only the sizes that hold temporary dice', () => {
		expect(
			endTemporaryHitDiceUpdates({
				8: { current: 6, temporary: 2 },
				10: { current: 3, temporary: 0 },
			}),
		).toEqual({
			'system.attributes.hitDice.8.current': 4,
			'system.attributes.hitDice.8.temporary': 0,
		});
		expect(endTemporaryHitDiceUpdates({ 8: { current: 3 } })).toBeNull();
	});
});
