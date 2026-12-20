import type { SpellIndexEntry } from '#utils/spell/getSpells.js';
import type { SpellCostActorLike } from '#types/spellCost.d.ts';
import type { SpellEffect } from './SpellReferenceCard.d.ts';

/** A Spend option of the feature that grants the spell, which is the only cost of its Granted Spells. */
export interface OnlyCostOption {
	appliesToSpell(spell: unknown): boolean;
	/** The cost words for this creature, or null when the cost is not fixed. */
	costTextFor(actor: unknown): string | null;
}

export interface LevelUpSpellCardProps {
	spell: SpellIndexEntry;
	/** Resolves the cast's cost, which depends on the character's class. */
	actor: SpellCostActorLike;
	/** The options that pay in place of the spell's own cost, when a feature grants the spell. */
	onlyCostOptions?: OnlyCostOption[];
	/** The hero as the cost of an only-cost option reads it after this level up. The actor by default. */
	actorAfterLevelUp?: unknown;
}

/**
 * Display data extracted from a spell's full system data.
 * Populated asynchronously after loading the spell via fromUuid.
 */
export interface SpellDisplayData {
	meta: string | null;
	requiresConcentration: boolean;
	targetType: string | null;
	spellRange: string | null;
	/** The cast's cost as shown, or null when the cast is free. */
	costLabel: string | null;
	effect: SpellEffect | null;
	baseEffect: string | null;
	higherLevelEffect: string | null;
}
