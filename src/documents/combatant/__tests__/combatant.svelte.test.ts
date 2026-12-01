/// <reference types="vitest/globals" />

import { initiativeRollLock } from '../../../utils/combat/initiativeRollLock.js';
import { NimbleCombatant } from '../combatant.svelte.js';

describe('NimbleCombatant', () => {
	it('rejects overwriting an active initiative roll lock with a different request id', async () => {
		const combatant = new NimbleCombatant(
			{
				id: 'combatant-active-lock',
				flags: {
					nimble: {
						initiativeRollLock: {
							requestId: 'request-active',
							userId: 'user-active',
							startedAt: Date.now(),
						},
					},
				},
			} as unknown as Combatant.CreateData,
			{},
		);

		const result = await combatant._preUpdate(
			{
				[initiativeRollLock.path]: {
					requestId: 'request-other',
					userId: 'user-other',
					startedAt: Date.now(),
				},
			},
			{},
			{},
		);

		expect(result).toBe(false);
	});

	it('allows replacing a stale initiative roll lock', async () => {
		const combatant = new NimbleCombatant(
			{
				id: 'combatant-stale-lock',
				flags: {
					nimble: {
						initiativeRollLock: {
							requestId: 'request-stale',
							userId: 'user-stale',
							startedAt: Date.now() - 16_000,
						},
					},
				},
			} as unknown as Combatant.CreateData,
			{},
		);

		const result = await combatant._preUpdate(
			{
				[initiativeRollLock.path]: {
					requestId: 'request-new',
					userId: 'user-new',
					startedAt: Date.now(),
				},
			},
			{},
			{},
		);

		expect(result).toBe(true);
	});

	it('allows clearing an active initiative roll lock', async () => {
		const combatant = new NimbleCombatant(
			{
				id: 'combatant-clear-lock',
				flags: {
					nimble: {
						initiativeRollLock: {
							requestId: 'request-clear',
							userId: 'user-clear',
							startedAt: Date.now(),
						},
					},
				},
			} as unknown as Combatant.CreateData,
			{},
		);

		const result = await combatant._preUpdate(
			{
				[initiativeRollLock.path]: null,
			},
			{},
			{},
		);

		expect(result).toBe(true);
	});
});

describe('NimbleCombatant.followToken', () => {
	const base = Object.getPrototypeOf(NimbleCombatant.prototype) as {
		prepareDerivedData?: () => void;
	};
	const original = base.prepareDerivedData;

	interface Look {
		img?: string | null;
		name?: string | null;
	}

	/** Core fills in only an image and a name that are empty. */
	function coreFills(this: Look & { token: { img: string; name: string } }) {
		this.img ||= this.token.img;
		this.name ||= this.token.name;
	}

	function combatantOf(stored: Look = {}) {
		const token = { img: 'tokens/tessa.webp', name: 'Tessa' };
		const combatant = new NimbleCombatant(
			{ _source: { img: null, name: null, ...stored }, ...stored, token } as never,
			{},
		);
		combatant.prepareDerivedData();
		return { token, combatant };
	}

	beforeEach(() => {
		base.prepareDerivedData = coreFills;
	});

	afterEach(() => {
		base.prepareDerivedData = original;
	});

	it('takes the image and the name that the token has now, and says that they changed', () => {
		const { token, combatant } = combatantOf();

		Object.assign(token, { img: 'tokens/owl.webp', name: 'Tessa (Owl)' });

		expect(combatant.followToken()).toBe(true);
		expect(combatant).toMatchObject({ img: 'tokens/owl.webp', name: 'Tessa (Owl)' });
		expect(combatant.followToken()).toBe(false);
	});

	it('keeps an image and a name that the GM gave to the combatant', () => {
		const { token, combatant } = combatantOf({ img: 'tokens/boss.webp', name: 'The Boss' });

		Object.assign(token, { img: 'tokens/owl.webp', name: 'Owl' });

		expect(combatant.followToken()).toBe(false);
		expect(combatant).toMatchObject({ img: 'tokens/boss.webp', name: 'The Boss' });
	});
});
