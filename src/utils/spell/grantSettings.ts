import { grantedSpellLinkOf } from './grantedSpellLink.js';

/** How the grant of a Granted Spell lets it be cast. Each setting defaults to the normal spell limit. */
export interface GrantSettings {
	/** The tier every cast resolves at, or null for the normal tier. */
	castTier: number | null;
	/** The grant pays the mana of the cast. An upcast above it still costs mana. */
	noMana: boolean;
	/** The spell casts above the unlocked tier. An upcast still stops at the unlocked tier. */
	ignoresUnlockedTier: boolean;
}

const NORMAL_GRANT_SETTINGS: Readonly<GrantSettings> = Object.freeze({
	castTier: null,
	noMana: false,
	ignoresUnlockedTier: false,
});

interface GrantRuleLike {
	type?: string;
	castTier?: number | null;
	mana?: 'normal' | 'none';
	unlockedTier?: 'normal' | 'ignore';
}

interface GrantActor {
	items?: { contents?: ReadonlyArray<{ id?: string | null; rules?: unknown }> };
}

interface MaybeGrantedSpell {
	flags?: Record<string, Record<string, unknown> | undefined> | null;
}

/**
 * The settings of the grant that a Granted Spell links to, read now, so an edit of the rule reaches
 * the spell at its next cast. A spell with no link, or whose grant is gone, casts normally.
 */
export function grantSettingsOf(
	actor: GrantActor | null | undefined,
	spell: MaybeGrantedSpell | null | undefined,
): Readonly<GrantSettings> {
	const link = spell ? grantedSpellLinkOf(spell) : null;
	if (!link) return NORMAL_GRANT_SETTINGS;
	const source = actor?.items?.contents?.find((item) => item.id === link.item);
	const rule = (source?.rules as Map<string, GrantRuleLike> | undefined)?.get?.(link.rule);
	if (rule?.type !== 'grantSpells') return NORMAL_GRANT_SETTINGS;
	return {
		castTier: rule.castTier ?? null,
		noMana: rule.mana === 'none',
		ignoresUnlockedTier: rule.unlockedTier === 'ignore',
	};
}
