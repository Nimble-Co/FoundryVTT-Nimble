import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	COMPANION_LINKS_FLAG,
	companionLinksOf,
	withCompanionLink,
	withoutCompanionLink,
} from '../companionLinks.js';

const heroWith = (stored: unknown) => ({
	getFlag: (scope: string, key: string) =>
		scope === SYSTEM_ID && key === COMPANION_LINKS_FLAG ? stored : undefined,
});

describe('companionLinksOf', () => {
	it('reads the uuids a hero has linked', () => {
		expect(companionLinksOf(heroWith(['Actor.grace', 'Actor.stabs']))).toEqual([
			'Actor.grace',
			'Actor.stabs',
		]);
	});

	it('has none for a hero that has never linked one', () => {
		expect(companionLinksOf(heroWith(undefined))).toEqual([]);
		expect(companionLinksOf(null)).toEqual([]);
	});

	it('ignores anything stored that is not a uuid', () => {
		expect(companionLinksOf(heroWith(['Actor.grace', '', 7, null]))).toEqual(['Actor.grace']);
	});

	it('survives a flag that is not a list at all', () => {
		expect(companionLinksOf(heroWith('Actor.grace'))).toEqual([]);
	});
});

describe('withCompanionLink', () => {
	it('adds a companion', () => {
		expect(withCompanionLink(['Actor.grace'], 'Actor.stabs')).toEqual([
			'Actor.grace',
			'Actor.stabs',
		]);
	});

	it('does not link the same companion twice', () => {
		expect(withCompanionLink(['Actor.grace'], 'Actor.grace')).toEqual(['Actor.grace']);
	});
});

describe('withoutCompanionLink', () => {
	it('removes only the companion asked for', () => {
		expect(withoutCompanionLink(['Actor.grace', 'Actor.stabs'], 'Actor.grace')).toEqual([
			'Actor.stabs',
		]);
	});

	it('leaves the links alone when the companion is not among them', () => {
		expect(withoutCompanionLink(['Actor.grace'], 'Actor.pip')).toEqual(['Actor.grace']);
	});
});
