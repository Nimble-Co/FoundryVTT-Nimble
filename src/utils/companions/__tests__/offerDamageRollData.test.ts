import { describe, expect, it } from 'vitest';
import offerDamageRollData from '../offerDamageRollData.js';

const STOMP = ['@summonerLevel + @checkTotal'];

describe('offerDamageRollData', () => {
	it('adds the summoner level and the check total the damage formula reads', () => {
		const prepared = offerDamageRollData({
			formulas: STOMP,
			summonerLevel: 7,
			checkTotal: 15,
		});

		expect(prepared).toEqual({
			ok: true,
			rollData: { summonerLevel: 7, checkTotal: 15 },
			fastForward: true,
		});
		if (prepared.ok) {
			expect(prepared.rollData.summonerLevel + prepared.rollData.checkTotal).toBe(22);
		}
	});

	it('keeps the summoning hero level when the taker is someone else', () => {
		const enemyCheck = 11;
		const songweaverLevel = 9;
		const prepared = offerDamageRollData({
			formulas: STOMP,
			summonerLevel: songweaverLevel,
			checkTotal: enemyCheck,
		});

		expect(prepared).toMatchObject({
			ok: true,
			rollData: { summonerLevel: 9, checkTotal: 11 },
		});
	});

	it('refuses a formula that needs a summoner when none was found', () => {
		expect(offerDamageRollData({ formulas: STOMP, summonerLevel: null, checkTotal: 15 })).toEqual({
			ok: false,
			reason: 'missingSummoner',
		});
	});

	it('leaves an offer that does not read those numbers alone', () => {
		expect(
			offerDamageRollData({ formulas: ['1d6'], summonerLevel: null, checkTotal: null }),
		).toEqual({ ok: true, rollData: {}, fastForward: false });
	});
});
