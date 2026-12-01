import { afterEach, describe, expect, it, vi } from 'vitest';

import { getCombatantImage } from '../combatantImage.js';

describe('getCombatantImage', () => {
	const baseGame = game;

	function tokenOf(src: string) {
		return { _source: { texture: { src } }, overrides: {}, texture: { src } };
	}

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function stubTokenizerModulesActive(tokenizer: boolean, vtta: boolean): void {
		const map = new Map([
			['tokenizer', { active: tokenizer }],
			['vtta-tokenizer', { active: vtta }],
		]);
		vi.stubGlobal('game', {
			...baseGame,
			modules: {
				get: (id: string) => map.get(id),
			},
		});
	}

	it('returns token texture when it is a normal path', () => {
		stubTokenizerModulesActive(false, false);
		const combatant = {
			token: tokenOf('systems/nimble/foo.webp'),
		} as unknown as Combatant.Implementation;

		expect(getCombatantImage(combatant)).toBe('systems/nimble/foo.webp');
	});

	it('returns the image that the token gets, also while it still shows the one before', () => {
		const token = tokenOf('tokens/tessa.webp');
		const imageOf = (change: object) =>
			getCombatantImage({ token: { ...token, ...change } } as unknown as Combatant.Implementation);

		expect(imageOf({ overrides: { texture: { src: 'tokens/owl.webp' } } })).toBe('tokens/owl.webp');
		expect(imageOf({ texture: { src: 'tokens/owl.webp' } })).toBe('tokens/tessa.webp');
	});

	it('skips tokenizer path when tokenizer modules are inactive', () => {
		stubTokenizerModulesActive(false, false);
		const combatant = {
			token: tokenOf('tokenizer/pc-images/chase.Token.webp'),
			img: 'icons/svg/mystery-man.svg',
		} as unknown as Combatant.Implementation;

		expect(getCombatantImage(combatant)).toBe('icons/svg/mystery-man.svg');
	});

	it('keeps tokenizer path when tokenizer module is active', () => {
		stubTokenizerModulesActive(true, false);
		const combatant = {
			token: tokenOf('tokenizer/pc-images/chase.Token.webp'),
		} as unknown as Combatant.Implementation;

		expect(getCombatantImage(combatant)).toBe('tokenizer/pc-images/chase.Token.webp');
	});

	it('falls through to actor portrait when token and combatant images are tokenizer paths', () => {
		stubTokenizerModulesActive(false, false);
		const combatant = {
			token: tokenOf('tokenizer/pc-images/x.Token.webp'),
			img: 'tokenizer/pc-images/x.Token.webp',
			actor: { img: 'icons/svg/cowled.svg' },
		} as unknown as Combatant.Implementation;

		expect(getCombatantImage(combatant, { includeActorImage: true })).toBe('icons/svg/cowled.svg');
	});
});
