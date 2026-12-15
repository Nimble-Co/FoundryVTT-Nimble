import { SYSTEM_ID } from '#system';
import { WINDOW_GRANT_ITEM_TYPES } from '../../models/rules/_itemTypes.js';
import { GRANTED_SPELL_FLAG, type GrantedSpellLink } from './grantedSpellLink.js';

/** An item the creation or level-up window read, with the id it has on the hero. */
export interface GrantHolder {
	id: string;
	type: string;
	system?: unknown;
}

type SpellSource = Record<string, unknown>;
type Flags = Record<string, Record<string, unknown> | undefined>;

interface NamedGrantRule {
	type?: string;
	id?: string;
	mode?: string;
	disabled?: boolean;
	uuids?: unknown;
}

function rulesOf(holder: GrantHolder): NamedGrantRule[] {
	const rules = (holder.system as { rules?: unknown } | undefined)?.rules;
	return Array.isArray(rules) ? (rules as NamedGrantRule[]) : [];
}

function namesSpell(rule: NamedGrantRule, uuid: string): boolean {
	return (
		rule.type === 'grantSpells' &&
		(rule.mode ?? 'auto') === 'auto' &&
		!rule.disabled &&
		typeof rule.id === 'string' &&
		Array.isArray(rule.uuids) &&
		rule.uuids.includes(uuid)
	);
}

/** The grant of a feature or background that names this compendium spell. */
function namedGrantOf(holders: readonly GrantHolder[], uuid: string): GrantedSpellLink | null {
	for (const holder of holders) {
		if (!WINDOW_GRANT_ITEM_TYPES.includes(holder.type)) continue;
		const rule = rulesOf(holder).find((each) => namesSpell(each, uuid));
		if (rule) return { item: holder.id, rule: rule.id as string, stays: true };
	}
	return null;
}

/**
 * Links each spell that the creation or level-up window gives from a grant that names it, so the
 * grant settings reach it. A spell from a school or a pick stays a plain spell. Sets the link on the
 * spell sources, which must be made with the Granted Spell create options.
 */
export function linkNamedFeatureGrants(
	spells: SpellSource[],
	holders: readonly GrantHolder[],
): void {
	for (const spell of spells) {
		const uuid = (spell._stats as { compendiumSource?: string | null } | undefined)
			?.compendiumSource;
		const link = uuid ? namedGrantOf(holders, uuid) : null;
		if (!link) continue;
		const flags = spell.flags as Flags | undefined;
		spell.flags = { ...flags, [SYSTEM_ID]: { ...flags?.[SYSTEM_ID], [GRANTED_SPELL_FLAG]: link } };
	}
}
