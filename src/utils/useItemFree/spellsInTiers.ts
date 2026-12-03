import type { CardEventText, SpellTierRange } from '#types/cardEvent.d.ts';
import type { StepActor, StepItem } from '#types/useItemStep.d.ts';
import { unusableReason } from '#utils/transformation/unusableReason.js';

type Caster = StepActor & { system?: { resources?: { highestUnlockedSpellTier?: number | null } } };
type Spell = StepItem & { system?: { identifier?: string; tier?: number } };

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

/**
 * The spells the caster knows, can use and can cast now, in the tier range: no tier above the one
 * the caster has unlocked. In tier order, then by name.
 */
export function spellsInTiers(caster: Caster | null | undefined, range: SpellTierRange): Spell[] {
	if (!caster) return [];
	const unlocked = caster.system?.resources?.highestUnlockedSpellTier ?? range.highest;
	const castable = { lowest: range.lowest, highest: Math.min(range.highest, unlocked) };
	const spells = [...(caster.items ?? [])].filter(
		(item): item is Spell =>
			isSpellInTiers(item as Spell, castable) && !unusableReason(caster, item as never),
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
