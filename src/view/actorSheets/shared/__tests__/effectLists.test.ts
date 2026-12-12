import { describe, expect, it } from 'vitest';
import { effectLists } from '../effectLists.ts';
import type { EffectLike } from '../sheetSource.ts';

const effect = (overrides: Partial<EffectLike> = {}): EffectLike => ({
	id: 'effect',
	name: 'Effect',
	img: '',
	disabled: false,
	statuses: [],
	origin: null,
	itemId: null,
	temporary: true,
	duration: '',
	lastsUntil: '',
	sourceName: '',
	escape: null,
	description: '',
	poolsLost: [],
	rules: [],
	...overrides,
});

describe('effectLists', () => {
	it('leaves a summon lifetime effect off the Effects tab', () => {
		const lists = effectLists(
			[
				effect({ id: 'rage', name: 'Raging' }),
				effect({ id: 'cast', name: 'Stompy', bookkeeping: true }),
			],
			[],
			{},
		);

		expect(lists.active.map((row) => row.id)).toEqual(['rage']);
		expect(lists.passive).toEqual([]);
	});
});
