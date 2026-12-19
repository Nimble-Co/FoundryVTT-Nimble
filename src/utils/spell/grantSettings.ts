import { grantedSpellLinkOf } from './grantedSpellLink.js';

const LANG = 'NIMBLE.rules.grantSpells';

const MANA_VALUES = ['normal', 'none'] as const;
const UNLOCKED_TIER_VALUES = ['normal', 'ignore'] as const;

/** Mana of a Granted Spell: `none`, the grant pays the cast tier. */
export type GrantMana = (typeof MANA_VALUES)[number];
/** Unlocked tier of a Granted Spell: `ignore`, it casts above the unlocked tier. */
export type GrantUnlockedTier = (typeof UNLOCKED_TIER_VALUES)[number];

/** On these item types the creation and level-up windows give plain spells, unless the rule names spells. */
const PLAIN_SPELL_ITEM_TYPES = new Set(['feature', 'background']);

/** The settings show where the rule gives Granted Spells: the auto mode, and not a plain-spell grant. */
function showWhen(
	data: Record<string, unknown>,
	{ itemType }: { itemType?: string } = {},
): boolean {
	if (data.mode !== 'auto') return false;
	const namesSpells = Array.isArray(data.uuids) && data.uuids.some(Boolean);
	return namesSpells || !itemType || !PLAIN_SPELL_ITEM_TYPES.has(itemType);
}

interface GrantSetting<V> {
	/** The normal spell limit, and the initial value of the field. */
	normal: V;
	/** The type that the rule tooltip names. */
	type: string;
	field(): foundry.data.fields.DataField.Any;
}

/** A setting with a closed list of values. The first value is the normal limit. Labels: `<key>.<value>`. */
function choiceSetting<V extends string>(
	key: string,
	values: readonly [V, ...V[]],
): GrantSetting<V> {
	return {
		normal: values[0],
		type: values.map((value) => `'${value}'`).join(' | '),
		field: () =>
			new foundry.data.fields.StringField({
				required: true,
				nullable: false,
				initial: values[0],
				label: `${LANG}.${key}.label`,
				hint: `${LANG}.${key}.hint`,
				choices: Object.fromEntries(values.map((value) => [value, `${LANG}.${key}.${value}`])),
				showWhen,
			} as foundry.data.fields.StringField.Options),
	};
}

/** A spell tier from 1 to 9, or null for the normal tier. */
function tierSetting(key: string): GrantSetting<number | null> {
	return {
		normal: null,
		type: 'number | null',
		field: () =>
			new foundry.data.fields.NumberField({
				required: false,
				nullable: true,
				initial: null,
				integer: true,
				min: 1,
				max: 9,
				label: `${LANG}.${key}.label`,
				hint: `${LANG}.${key}.hint`,
				showWhen,
			} as foundry.data.fields.NumberField.Options),
	};
}

/** A count of 0 or more, or null for the normal count. */
function countSetting(key: string): GrantSetting<number | null> {
	return {
		normal: null,
		type: 'number | null',
		field: () =>
			new foundry.data.fields.NumberField({
				required: false,
				nullable: true,
				initial: null,
				integer: true,
				min: 0,
				label: `${LANG}.${key}.label`,
				hint: `${LANG}.${key}.hint`,
				showWhen,
			} as foundry.data.fields.NumberField.Options),
	};
}

/** An on or off setting. Off is the normal limit. */
function booleanSetting(key: string): GrantSetting<boolean> {
	return {
		normal: false,
		type: 'boolean',
		field: () =>
			new foundry.data.fields.BooleanField({
				required: true,
				nullable: false,
				initial: false,
				label: `${LANG}.${key}.label`,
				hint: `${LANG}.${key}.hint`,
				showWhen,
			} as foundry.data.fields.BooleanField.Options),
	};
}

/**
 * Each grant setting, in one place: the rule schema, the rule type and `grantSettingsOf` read this
 * table. A new setting is one entry here, its lang keys, and the code that reads it.
 */
const GRANT_SETTINGS = {
	castTier: tierSetting('castTier'),
	mana: choiceSetting('mana', MANA_VALUES),
	unlockedTier: choiceSetting('unlockedTier', UNLOCKED_TIER_VALUES),
	castActions: countSetting('castActions'),
	wandCheck: booleanSetting('wandCheck'),
};

type GrantSettingKey = keyof typeof GRANT_SETTINGS;

/** How the grant of a Granted Spell lets it be cast. Each setting defaults to the normal spell limit. */
export type GrantSettings = { [K in GrantSettingKey]: (typeof GRANT_SETTINGS)[K]['normal'] };

const SETTING_KEYS = Object.keys(GRANT_SETTINGS) as GrantSettingKey[];

const NORMAL_GRANT_SETTINGS = Object.freeze(
	Object.fromEntries(SETTING_KEYS.map((key) => [key, GRANT_SETTINGS[key].normal])) as GrantSettings,
);

/** The schema fields of the grant settings, for the Grant Spells rule. */
export function grantSettingFields() {
	return Object.fromEntries(SETTING_KEYS.map((key) => [key, GRANT_SETTINGS[key].field()])) as {
		[K in GrantSettingKey]: foundry.data.fields.DataField.Any;
	};
}

/** The types of the grant settings, for the rule tooltip. */
export function grantSettingTypes(): [string, string][] {
	return SETTING_KEYS.map((key) => [key, GRANT_SETTINGS[key].type]);
}

type GrantRuleLike = { type?: string } & Partial<Record<GrantSettingKey, unknown>>;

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
	return Object.fromEntries(
		SETTING_KEYS.map((key) => [key, rule[key] ?? NORMAL_GRANT_SETTINGS[key]]),
	) as GrantSettings;
}
