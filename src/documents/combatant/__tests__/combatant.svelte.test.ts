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
		toObject?: () => object;
	};
	const original = { prepare: base.prepareDerivedData, toObject: base.toObject };

	interface Look {
		img?: string | null;
		name?: string | null;
	}

	const tessa = { img: 'tokens/tessa.webp', name: 'Tessa' };

	function tokenOf({ img, name }: typeof tessa) {
		return {
			_source: { name, texture: { src: img } },
			overrides: {} as { texture?: { src: string } },
			name,
			texture: { src: img },
		};
	}

	/** As core does: an effect changes the prepared values, and an animation starts from the old image. */
	function change(token: ReturnType<typeof tokenOf>, { img, name }: typeof tessa) {
		token.overrides = { texture: { src: img } };
		token.name = name;
	}

	/** Core fills in only an image and a name that are empty. */
	function coreFills(this: Look & { token: ReturnType<typeof tokenOf> }) {
		this.img ||= this.token.texture.src;
		this.name ||= this.token.name;
	}

	function combatantOf(stored: Look = {}) {
		const token = tokenOf(tessa);
		const combatant = new NimbleCombatant(
			{ _source: { img: null, name: null, ...stored }, ...stored, token } as never,
			{},
		);
		combatant.prepareDerivedData();
		return { token, combatant };
	}

	beforeEach(() => {
		base.prepareDerivedData = coreFills;
		vi.stubGlobal('foundry', {
			...foundry,
			helpers: {
				media: { VideoHelper: { hasVideoExtension: (src: string) => src.endsWith('.webm') } },
			},
		});
	});

	afterEach(() => {
		base.prepareDerivedData = original.prepare;
		base.toObject = original.toObject;
		vi.unstubAllGlobals();
	});

	it('takes the image and the name that the token gets, also while core animates to them', () => {
		const { token, combatant } = combatantOf();

		change(token, { img: 'tokens/owl.webp', name: 'Tessa (Owl)' });

		expect(combatant.followToken()).toBe(true);
		expect(combatant).toMatchObject({ img: 'tokens/owl.webp', name: 'Tessa (Owl)' });
		expect(combatant.followToken()).toBe(false);
	});

	it('leaves the image of a video to core, which makes a thumbnail', () => {
		const combatant = new NimbleCombatant(
			{
				_source: { img: null, name: null },
				token: tokenOf({ img: 'tokens/owl.webm', name: 'Owl' }),
			} as never,
			{},
		);

		combatant.prepareBaseData();

		expect(combatant.img).toBeFalsy();
		expect(combatant.name).toBe('Owl');
	});

	it('does not store the image and the name that it only shows', () => {
		const stored = { img: null, name: null };
		base.toObject = () => ({ ...stored });
		const { combatant } = combatantOf();

		expect(combatant).toMatchObject(tessa);
		expect(combatant.toObject()).toEqual(stored);
	});

	it('follows the token when it has a stored copy of the image and the name of the token', () => {
		const { token, combatant } = combatantOf(tessa);

		change(token, { img: 'tokens/owl.webp', name: 'Tessa (Owl)' });

		expect(combatant.followToken()).toBe(true);
		expect(combatant).toMatchObject({ img: 'tokens/owl.webp', name: 'Tessa (Owl)' });
	});

	it('keeps an image and a name that the GM gave to the combatant', () => {
		const { token, combatant } = combatantOf({ img: 'tokens/boss.webp', name: 'The Boss' });

		change(token, { img: 'tokens/owl.webp', name: 'Owl' });

		expect(combatant.followToken()).toBe(false);
		expect(combatant).toMatchObject({ img: 'tokens/boss.webp', name: 'The Boss' });
	});
});
