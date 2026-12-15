import type { CardEventText, SpellSchoolFilter, SpellTierRange } from '#types/cardEvent.d.ts';
import type { CastTierOptions, SpellCostActorLike, SpellLike } from '#types/spellCost.d.ts';
import type { StepActor, StepItem } from '#types/useItemStep.d.ts';
import { spellSchoolTurnKey, usedThisTurn } from '#utils/combat/perTurnUse.js';
import { exceedsUnlockedSpellTier } from '#utils/spell/spellCost.js';

type Caster = StepActor & { system?: { resources?: { highestUnlockedSpellTier?: number | null } } };
type Spell = StepItem & { system?: { identifier?: string; tier?: number; school?: string } };

const tierText = (tier: number): CardEventText => ({
	key: (CONFIG.NIMBLE.spellTiers as Record<number, string>)[tier] ?? '',
});
const tierOf = (spell: { system?: { tier?: number } | null }) => Number(spell.system?.tier ?? 0);

/** A spell whose tier is in the range. */
export function isSpellInTiers(
	item: { type?: string | null; system?: { tier?: number } | null } | null | undefined,
	{ lowest, highest }: SpellTierRange,
): boolean {
	if (item?.type !== 'spell') return false;
	const tier = tierOf(item);
	return tier >= lowest && tier <= highest;
}

interface GrantRule {
	type?: string;
	mode?: string;
	schools?: unknown;
	chosenSchools?: unknown;
}

/** The schools that a Grant Spells rule makes known: those it lists, or those the player picked. */
function schoolsOfGrant({ type, mode = 'auto', schools, chosenSchools }: GrantRule): unknown[] {
	if (type !== 'grantSpells') return [];
	const listed = mode === 'auto' ? schools : mode === 'selectSchool' ? chosenSchools : null;
	return Array.isArray(listed) ? listed : [];
}

/** The spell schools that the Grant Spells rules of the caster's features give it. */
function knownSpellSchools(caster: Caster): Set<string> {
	const schools = new Set<string>();
	for (const item of caster.items ?? []) {
		const rules = (item as { system?: { rules?: unknown } }).system?.rules;
		if (item.type !== 'feature' || !Array.isArray(rules)) continue;
		for (const school of (rules as GrantRule[]).flatMap(schoolsOfGrant)) {
			if (typeof school === 'string' && school !== 'known') schools.add(school);
		}
	}
	return schools;
}

/** A test of whether a spell's school passes the filter, for this caster. */
export function spellSchoolTest(
	caster: Caster,
	{ known, notCastThisTurn }: SpellSchoolFilter = {},
) {
	const knownSchools = known ? knownSpellSchools(caster) : null;
	return (spell: Spell) => {
		const school = spell.system?.school ?? '';
		if (knownSchools && !knownSchools.has(school)) return false;
		return !notCastThisTurn || !usedThisTurn(caster as never, spellSchoolTurnKey(school));
	};
}

interface SpellsInTiersOptions extends CastTierOptions {
	/** Only spells of the schools that this filter lets through. */
	schools?: SpellSchoolFilter;
}

/**
 * The spells the caster knows, can use and can cast now, in the tier range: no spell that the
 * cast path refuses above the unlocked tier, and of the schools that `schools` lets through. In
 * tier order, then by name.
 */
export function spellsInTiers(
	caster: Caster | null | undefined,
	range: SpellTierRange,
	{ schools, ...tierOptions }: SpellsInTiersOptions = {},
): Spell[] {
	if (!caster) return [];
	const items = [...(caster.items ?? [])];
	const costActor = { system: caster.system, items: { contents: items } } as SpellCostActorLike;
	const ofSchool = spellSchoolTest(caster, schools);
	const spells = items.filter(
		(item): item is Spell =>
			isSpellInTiers(item as Spell, range) &&
			!item.unusable &&
			!exceedsUnlockedSpellTier(costActor, item as SpellLike, tierOptions) &&
			ofSchool(item as Spell),
	);
	return spells.sort((a, b) => tierOf(a) - tierOf(b) || a.name.localeCompare(b.name));
}

/** The tiers in words, such as "Tier 2" or "Cantrip to Tier 4". */
export function spellTiersText({ lowest, highest }: SpellTierRange): CardEventText {
	if (lowest === highest) return tierText(lowest);
	return {
		key: 'NIMBLE.chat.freeUse.tierRange',
		data: { lowest: tierText(lowest), highest: tierText(highest) },
	};
}
