import { SYSTEM_ID } from '#system';
import { WINDOW_GRANT_ITEM_TYPES } from '../../models/rules/_itemTypes.js';
import type { GrantSpellsRule, GrantSpellsRuleData } from '../../models/rules/grantSpells.js';
import { GRANTED_SPELL_FLAG, type GrantedSpellLink } from './grantedSpellLink.js';

/** An item the creation or level-up window read, with the id it has on the hero. */
interface GrantHolder {
	id: string;
	type: string;
	system?: unknown;
}

type SpellSource = Record<string, unknown>;
type Flags = Record<string, Record<string, unknown> | undefined>;

type NamedGrantRule = Partial<GrantSpellsRuleData & Pick<GrantSpellsRule, 'mode'>>;

function rulesOf(holder: GrantHolder): NamedGrantRule[] {
	const rules = (holder.system as { rules?: unknown } | undefined)?.rules;
	return Array.isArray(rules) ? (rules as NamedGrantRule[]) : [];
}

function namesSpell(rule: NamedGrantRule, uuid: string): boolean {
	return (
		rule.type === 'grantSpells' &&
		(rule.mode ?? 'auto') === 'auto' &&
		typeof rule.id === 'string' &&
		Array.isArray(rule.uuids) &&
		rule.uuids.includes(uuid)
	);
}

/** The feature or background whose grant names this compendium spell, and that grant. */
function namedGrantHolderOf<Holder extends GrantHolder>(
	holders: readonly Holder[],
	uuid: string,
): { holder: Holder; rule: NamedGrantRule } | null {
	for (const holder of holders) {
		if (!WINDOW_GRANT_ITEM_TYPES.includes(holder.type)) continue;
		const rule = rulesOf(holder).find((each) => namesSpell(each, uuid));
		if (rule) return { holder, rule };
	}
	return null;
}

function namedGrantOf(holders: readonly GrantHolder[], uuid: string): GrantedSpellLink | null {
	const named = namedGrantHolderOf(holders, uuid);
	return named ? { item: named.holder.id, rule: named.rule.id as string, stays: true } : null;
}

interface OptionHolder extends GrantHolder {
	rules?: { values(): Iterable<unknown> };
}

interface OnlyCostRule {
	type?: string;
	replacesSpellCost?: boolean;
	onlyCostOfGrantedSpells?: boolean;
}

/**
 * The Spend options of the item whose grant names this spell, that are the only cost of its Granted
 * Spells. The level-up window reads them before the item is on the hero.
 */
export function onlyCostOptionsOfNamedGrant<Option = unknown>(
	holders: readonly OptionHolder[],
	uuid: string,
): Option[] {
	const holder = namedGrantHolderOf(holders, uuid)?.holder;
	return [...(holder?.rules?.values() ?? [])].filter((rule) => {
		const option = rule as OnlyCostRule;
		return (
			option.type === 'useOption' &&
			option.replacesSpellCost === true &&
			option.onlyCostOfGrantedSpells === true
		);
	}) as Option[];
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
