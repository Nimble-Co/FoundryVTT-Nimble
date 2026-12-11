import { describe, expect, it } from 'vitest';
import {
	type ControlUser,
	controlForKind,
	controllersOf,
	controlPatch,
} from '../companionControl.js';

const user = (id: string, overrides: Partial<ControlUser> = {}): ControlUser => ({
	id,
	isGM: false,
	ownsSummoner: false,
	ownsACharacter: true,
	...overrides,
});

const OWNER = 3;

describe('controlForKind', () => {
	it('gives an Adventuring Companion to any hero, because any hero may run it', () => {
		expect(controlForKind('adventuringCompanion')).toBe('anyHero');
	});

	it('gives a sidekick to its own hero', () => {
		expect(controlForKind('sidekick')).toBe('summoner');
	});

	it('gives a pet to its own hero, which is the only sensible reading of silence', () => {
		expect(controlForKind('pet')).toBe('summoner');
		expect(controlForKind(null)).toBe('summoner');
	});
});

describe('controllersOf', () => {
	const players = [
		user('vesper', { ownsSummoner: true }),
		user('briar'),
		user('gm', { isGM: true, ownsSummoner: true }),
	];

	it('gives the summoner control to the players who own the summoner', () => {
		expect(controllersOf('summoner', players)).toEqual(['vesper']);
	});

	it('gives any-hero control to every player who runs a character', () => {
		expect(controllersOf('anyHero', players)).toEqual(['vesper', 'briar']);
	});

	it('grants nobody when the GM keeps control', () => {
		expect(controllersOf('gm', players)).toEqual([]);
	});

	it('grants nobody when the feature never said who controls it', () => {
		expect(controllersOf(null, players)).toEqual([]);
	});

	it('never grants a GM, who can already reach it', () => {
		expect(controllersOf('anyHero', players)).not.toContain('gm');
	});
});

describe('controlPatch', () => {
	it('makes the controller an owner', () => {
		const patch = controlPatch({}, [], ['vesper'], OWNER);

		expect(patch).toEqual({ ownership: { vesper: OWNER }, granted: ['vesper'] });
	});

	it('takes back only what it granted', () => {
		const patch = controlPatch({ vesper: OWNER }, ['vesper'], [], OWNER);

		expect(patch).toEqual({ ownership: { '-=vesper': null }, granted: [] });
	});

	it('leaves ownership somebody set by hand alone, and never claims it', () => {
		const patch = controlPatch({ briar: OWNER }, [], ['briar'], OWNER);

		expect(patch).toBeNull();
	});

	it('does not strip a hand-set owner when control moves elsewhere', () => {
		// briar was made an owner outside this system, so revoking vesper must not touch briar
		const patch = controlPatch({ briar: OWNER, vesper: OWNER }, ['vesper'], ['briar'], OWNER);

		expect(patch?.ownership).toEqual({ '-=vesper': null });
		expect(patch?.granted).toEqual([]);
	});

	it('writes nothing when the creature is already in the right hands', () => {
		expect(controlPatch({ vesper: OWNER }, ['vesper'], ['vesper'], OWNER)).toBeNull();
	});

	it('moves control from one player to another in a single change', () => {
		const patch = controlPatch({ vesper: OWNER }, ['vesper'], ['briar'], OWNER);

		expect(patch).toEqual({ ownership: { briar: OWNER, '-=vesper': null }, granted: ['briar'] });
	});

	it('does not try to delete a grant the world has already lost', () => {
		const patch = controlPatch({}, ['vesper'], [], OWNER);

		expect(patch?.ownership).toEqual({});
		expect(patch?.granted).toEqual([]);
	});
});
