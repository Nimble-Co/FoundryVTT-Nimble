import { afterEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { combatFlagHolders } from '../combatFlagHolders.js';

afterEach(() => vi.unstubAllGlobals());

describe('Actors flagged with a combat', () => {
	const flagged = (combatId: string | undefined) => ({
		getFlag: (_scope: string, key: string) => (key === 'someCombat' ? combatId : undefined),
	});
	const unlinkedToken = (combatId: string | undefined) => ({
		actorLink: false,
		_source: { delta: { flags: { [SYSTEM_ID]: { someCombat: combatId } } } },
		actor: flagged(combatId),
	});

	it('finds the world actors and unlinked tokens whose flag names this combat, and no others', () => {
		const inThisCombat = flagged('combat');
		const inOtherCombat = flagged('next combat');
		const tokenHere = unlinkedToken('combat');
		const tokenElsewhere = unlinkedToken('next combat');
		vi.stubGlobal('game', {
			actors: { contents: [inThisCombat, inOtherCombat, flagged(undefined)] },
			scenes: {
				contents: [
					{ tokens: { contents: [tokenHere, tokenElsewhere] } },
					{ tokens: { contents: [{ actorLink: true, _source: {}, actor: inThisCombat }] } },
				],
			},
		});

		expect(combatFlagHolders('someCombat', 'combat')).toEqual([inThisCombat, tokenHere.actor]);
	});
});
