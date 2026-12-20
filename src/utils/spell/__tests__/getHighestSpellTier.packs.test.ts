import { describe, expect, it } from 'vitest';
import type { NimbleCharacter } from '#documents/actor/character.js';
import { loadAllFeatureDocs } from '../../../../tests/fixtures/classProgression.js';
import { Predicate, type RawPredicate } from '../../../etc/Predicate.js';
import { getHighestSpellTier } from '../getHighestSpellTier.js';

type RawRule = { type?: string; [key: string]: unknown };

function createActorFromPackFeatures(
	classIdentifier: string,
	level: number,
	{ subclass }: { subclass?: string } = {},
): NimbleCharacter {
	const domain = new Set([`level:${level}`]);
	const items = loadAllFeatureDocs()
		.filter((feature) => feature.system.class === classIdentifier)
		.filter((feature) => {
			if (!feature.system.subclass) return true;
			return subclass !== undefined && feature.system.group === subclass;
		})
		.map((feature) => ({
			type: 'feature',
			rules: new Map(
				((feature.system.rules ?? []) as RawRule[]).map((rule, index) => {
					// Rule preparation binds `appliesTo` to the authored predicate,
					// evaluated against the actor's domain. Bind the same thing here so
					// the pack ladders are read through the real predicate engine.
					const raw = (rule.predicate ?? {}) as RawPredicate;
					const prepared = {
						...rule,
						appliesTo: () => new Predicate(raw).test(domain),
					};
					return [String(index), prepared] as const;
				}),
			),
		}));

	return {
		levels: { character: level, classes: {} },
		items: { contents: items },
	} as unknown as NimbleCharacter;
}

// The authored class ladders these assert against are the source of truth the
// deleted global level table contradicted, including at the first rung: every
// caster's first tiered grant arrives at level 2 or later, never level 1.
describe('getHighestSpellTier against authored pack ladders', () => {
	it.each([
		[1, 0],
		[2, 1],
		[3, 1],
		[4, 2],
		[6, 3],
		[8, 4],
		[10, 5],
		[12, 6],
		[14, 7],
		[16, 8],
		[18, 9],
		[20, 9],
	])('unlocks tier %2$i for a level %1$i Mage', (level, expectedTier) => {
		expect(getHighestSpellTier(createActorFromPackFeatures('mage', level))).toBe(expectedTier);
	});

	it.each([
		[1, 0],
		[2, 1],
		[4, 1],
		[5, 2],
		[7, 3],
		[9, 3],
		[10, 4],
		[12, 4],
		[13, 5],
		[16, 6],
		[19, 7],
		[20, 7],
	])('unlocks tier %2$i for a level %1$i Shadowmancer', (level, expectedTier) => {
		expect(getHighestSpellTier(createActorFromPackFeatures('shadowmancer', level))).toBe(
			expectedTier,
		);
	});

	it('derives the same Shadowmancer ladder with a subclass attached', () => {
		const actor = createActorFromPackFeatures('shadowmancer', 13, {
			subclass: 'pact-of-the-red-dragon',
		});
		expect(getHighestSpellTier(actor)).toBe(5);
	});

	it.each([
		[2, 0],
		[3, 1],
		[6, 1],
		[7, 2],
		[10, 2],
		[11, 3],
		[14, 3],
		[15, 4],
		[20, 4],
	])(
		'unlocks tier %2$i for a level %1$i Spellblade: Deep Knowledge lets them choose spells of that tier',
		(level, expectedTier) => {
			const actor = createActorFromPackFeatures('commander', level, { subclass: 'spellblade' });
			expect(getHighestSpellTier(actor)).toBe(expectedTier);
		},
	);

	it('treats a Commander of another subclass as having no unlocked tier', () => {
		const actor = createActorFromPackFeatures('commander', 15, {
			subclass: 'champion-of-the-vanguard',
		});
		expect(getHighestSpellTier(actor)).toBe(0);
	});

	it('treats a Berserker as having no unlocked tier at any level', () => {
		for (const level of [1, 5, 10, 15, 20]) {
			expect(getHighestSpellTier(createActorFromPackFeatures('berserker', level))).toBe(0);
		}
	});
});
