import { describe, expect, it } from 'vitest';
import { computeUpcastBounds } from '../computeUpcastBounds.js';

describe('computeUpcastBounds', () => {
	it('clamps the slider to the mana on hand when resource spending is automated', () => {
		const bounds = computeUpcastBounds({
			spellTier: 1,
			resources: { mana: { current: 2 }, highestUnlockedSpellTier: 5 },
			enforceManaCost: true,
		});

		expect(bounds).toEqual({ currentMana: 2, maxTier: 5, maxMana: 2, freeTierLimits: false });
	});

	it('lets the highest cast tier of a grant take the place of the unlocked tier', () => {
		const bounds = computeUpcastBounds({
			spellTier: 4,
			resources: { mana: { current: 9 }, highestUnlockedSpellTier: 2 },
			enforceManaCost: true,
			highestCastTier: 4,
		});

		expect(bounds).toEqual({ currentMana: 9, maxTier: 4, maxMana: 4, freeTierLimits: false });
	});

	it('ignores mana but keeps the tier ladder when resource spending is manual', () => {
		const bounds = computeUpcastBounds({
			spellTier: 1,
			resources: { mana: { current: 2 }, highestUnlockedSpellTier: 5 },
			enforceManaCost: false,
		});

		expect(bounds).toEqual({ currentMana: 2, maxTier: 5, maxMana: 5, freeTierLimits: false });
	});

	it('never offers more than the ladder even with mana to spare', () => {
		const bounds = computeUpcastBounds({
			spellTier: 2,
			resources: { mana: { current: 12 }, highestUnlockedSpellTier: 4 },
			enforceManaCost: true,
		});

		expect(bounds.maxMana).toBe(4);
	});

	it.each([
		['no resources node', undefined],
		['a null resources node', null],
	])('casts at the spell tier for an actor with %s', (_label, resources) => {
		const bounds = computeUpcastBounds({ spellTier: 3, resources, enforceManaCost: false });

		expect(bounds).toEqual({ currentMana: 0, maxTier: 3, maxMana: 3, freeTierLimits: false });
	});

	it('casts at the spell tier when the ladder is unset on an actor with resources', () => {
		const bounds = computeUpcastBounds({
			spellTier: 3,
			resources: { mana: { current: 10 }, highestUnlockedSpellTier: null },
			enforceManaCost: false,
		});

		expect(bounds.maxTier).toBe(3);
		expect(bounds.maxMana).toBe(3);
	});

	it('offers no upcast for a flat cost the caster would not pay more for', () => {
		const bounds = computeUpcastBounds({
			spellTier: 1,
			resources: { mana: { current: 0 }, highestUnlockedSpellTier: 5 },
			enforceManaCost: false,
			flatCost: true,
		});

		expect(bounds).toEqual({ currentMana: 0, maxTier: 1, maxMana: 1, freeTierLimits: false });
	});

	it('keeps the ladder for a flat cost when a class pins the cast tier', () => {
		const bounds = computeUpcastBounds({
			spellTier: 1,
			resources: { mana: { current: 0 }, highestUnlockedSpellTier: 5 },
			enforceManaCost: false,
			flatCost: true,
			pinnedCastTier: 5,
		});

		expect(bounds).toEqual({ currentMana: 0, maxTier: 5, maxMana: 5, freeTierLimits: false });
	});

	it('leaves a cantrip at tier 0 when the actor has no ladder', () => {
		const bounds = computeUpcastBounds({
			spellTier: 0,
			resources: undefined,
			enforceManaCost: true,
		});

		expect(bounds).toEqual({ currentMana: 0, maxTier: 0, maxMana: 0, freeTierLimits: false });
	});

	it('bounds a cantrip by the ladder like any other spell', () => {
		const bounds = computeUpcastBounds({
			spellTier: 0,
			resources: { mana: { current: 4 }, highestUnlockedSpellTier: 2 },
			enforceManaCost: true,
		});

		expect(bounds).toEqual({ currentMana: 4, maxTier: 2, maxMana: 2, freeTierLimits: false });
	});

	it('stops at the highest tier of a free use, and says so, when it is below the ladder', () => {
		const resources = { mana: { current: 9 }, highestUnlockedSpellTier: 6 };
		const free = computeUpcastBounds({
			spellTier: 2,
			resources,
			enforceManaCost: true,
			highestTier: 4,
		});
		const ladder = computeUpcastBounds({
			spellTier: 2,
			resources,
			enforceManaCost: true,
			highestTier: 7,
		});

		expect(free).toEqual({ currentMana: 9, maxTier: 4, maxMana: 4, freeTierLimits: true });
		expect(ladder).toEqual({ currentMana: 9, maxTier: 6, maxMana: 6, freeTierLimits: false });
	});
});
