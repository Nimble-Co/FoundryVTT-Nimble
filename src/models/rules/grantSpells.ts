import { EQUIPPABLE_OBJECT_TYPES } from '../../utils/equippableObjectTypes.js';
import type { RuleItemTypes } from './_itemTypes.js';
import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

/** The creation and level-up windows grant from these item types, so the runtime grant skips them. */
const WINDOW_GRANT_ITEM_TYPES: readonly string[] = ['feature', 'background'];

/** A pick works here: the windows make it on a feature or background, and the unlocked tier reads it on a class or subclass. */
const PICK_ITEM_TYPES = ['feature', 'background', 'class', 'subclass'] as const;

function isNonEquippableObject(item: { type: string; system?: unknown }): boolean {
	const objectType = (item.system as { objectType?: string } | undefined)?.objectType ?? '';
	return item.type === 'object' && !EQUIPPABLE_OBJECT_TYPES.has(objectType);
}

function schema() {
	const { fields } = foundry.data;

	return {
		type: new fields.StringField({ required: true, nullable: false, initial: 'grantSpells' }),
		// Spell source filters
		schools: new fields.ArrayField(
			new fields.StringField({
				choices: () => [...Object.keys(CONFIG.NIMBLE.spellSchools), 'known'],
			}),
			{
				required: false,
				nullable: false,
				initial: [],
				label: 'NIMBLE.rules.grantSpells.schools.label',
			},
		),
		tiers: new fields.ArrayField(new fields.NumberField({ integer: true, min: 0, max: 9 }), {
			required: false,
			nullable: false,
			initial: [0],
			label: 'NIMBLE.rules.grantSpells.tiers.label',
		}),
		// When true, only grant utility spells; when false, only grant non-utility spells
		utilityOnly: new fields.BooleanField({
			required: false,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.grantSpells.utilityOnly.label',
		}),
		// Specific spell UUIDs (alternative to school/tier filtering)
		uuids: new fields.ArrayField(
			new fields.StringField(
				withWidget({
					required: false,
					nullable: false,
					initial: '',
					widget: 'documentUuid',
					documentTypes: ['Item.spell'],
				}),
			),
			{
				required: false,
				nullable: false,
				initial: [],
				label: 'NIMBLE.rules.grantSpells.uuids.label',
				hint: 'NIMBLE.rules.grantSpells.uuids.hint',
			},
		),
		// Grant mode
		mode: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'auto',
			label: 'NIMBLE.rules.grantSpells.mode.label',
			choices: ['auto', 'selectSchool', 'selectSpell'],
		}),
		// For selectSchool / selectSpell: how many schools/spells to choose. Hidden in `auto`.
		count: new fields.NumberField({
			required: false,
			nullable: true,
			initial: null,
			integer: true,
			min: 1,
			label: 'NIMBLE.rules.grantSpells.count.label',
			showWhen: (data) => data.mode === 'selectSchool' || data.mode === 'selectSpell',
		} as unknown as never),
		// Grant settings: read at cast time through the link of each Granted Spell.
		castTier: new fields.NumberField({
			required: false,
			nullable: true,
			initial: null,
			integer: true,
			min: 1,
			max: 9,
			label: 'NIMBLE.rules.grantSpells.castTier.label',
			hint: 'NIMBLE.rules.grantSpells.castTier.hint',
		}),
		mana: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'normal',
			label: 'NIMBLE.rules.grantSpells.mana.label',
			hint: 'NIMBLE.rules.grantSpells.mana.hint',
			choices: {
				normal: 'NIMBLE.rules.grantSpells.mana.normal',
				none: 'NIMBLE.rules.grantSpells.mana.none',
			},
		}),
		unlockedTier: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'normal',
			label: 'NIMBLE.rules.grantSpells.unlockedTier.label',
			hint: 'NIMBLE.rules.grantSpells.unlockedTier.hint',
			choices: {
				normal: 'NIMBLE.rules.grantSpells.unlockedTier.normal',
				ignore: 'NIMBLE.rules.grantSpells.unlockedTier.ignore',
			},
		}),
		chosenSchools: new fields.ArrayField(
			new fields.StringField({ choices: () => Object.keys(CONFIG.NIMBLE.spellSchools) }),
			{
				required: false,
				nullable: false,
				initial: [],
				label: 'NIMBLE.rules.grantSpells.chosenSchools.label',
				hint: 'NIMBLE.rules.grantSpells.chosenSchools.hint',
				showWhen: (data: Record<string, unknown>) => data.mode === 'selectSchool',
			} as unknown as never,
		),
	};
}

declare namespace GrantSpellsRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * Rule that grants spells during character creation.
 *
 * Supports four grant modes:
 * 1. Auto-grant by school - Grant all spells matching school(s) + tier(s)
 * 2. Auto-grant by UUID - Grant specific spells by UUID
 * 3. School selection - User chooses N schools, then grants all matching spells
 * 4. Spell selection - User chooses N individual spells from the filtered pool
 */
class GrantSpellsRule extends NimbleBaseRule<GrantSpellsRule.Schema> {
	static override worksOnEffects = false;

	static override group = 'grants';
	static override description = 'NIMBLE.rules.grantSpells.description';
	static override icon = 'fa-solid fa-wand-magic-sparkles';

	/** A grant with no choice works on every item type. Only the creation and level-up windows make a pick. */
	static override itemTypesFor(data: Record<string, unknown>): RuleItemTypes {
		const picks = data.mode === 'selectSchool' || data.mode === 'selectSpell';
		return picks ? PICK_ITEM_TYPES : null;
	}

	declare schools: string[];

	declare tiers: number[];

	declare utilityOnly: boolean;

	declare uuids: string[];

	declare mode: 'auto' | 'selectSchool' | 'selectSpell';

	declare count: number | null;

	declare chosenSchools: string[];

	declare castTier: number | null;

	declare mana: 'normal' | 'none';

	declare unlockedTier: 'normal' | 'ignore';

	static override defineSchema(): GrantSpellsRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['schools', 'string[]'],
				['tiers', 'number[]'],
				['utilityOnly', 'boolean'],
				['uuids', 'string[]'],
				['mode', "'auto' | 'selectSchool' | 'selectSpell'"],
				['count', 'number | null'],
				['chosenSchools', 'string[]'],
				['castTier', 'number | null'],
				['mana', "'normal' | 'none'"],
				['unlockedTier', "'normal' | 'ignore'"],
			]),
		);
	}

	/**
	 * The rule gives its Granted Spells to the hero now. Named spells and the auto mode, on an item
	 * that the creation and level-up windows do not read. A weapon, armor or shield grants while
	 * equipped (its rules are on); another object grants while it is on the hero. An Unusable item
	 * is left out by the caller.
	 */
	get grantsNow(): boolean {
		const { item } = this;
		if (this.mode !== 'auto' || this.invalid || !item || !this.isOnActor) return false;
		if (WINDOW_GRANT_ITEM_TYPES.includes(item.type)) return false;
		if (this.disabled && !isNonEquippableObject(item)) return false;
		return (
			this.predicate.size === 0 || this.predicate.test(this.domainWith([...this.parentDomain]))
		);
	}

	/**
	 * Returns whether this rule requires user selection (school or spell selection mode)
	 */
	get requiresSelection(): boolean {
		return this.mode === 'selectSchool' || this.mode === 'selectSpell';
	}

	/**
	 * Returns whether this rule grants specific spells by UUID
	 */
	get grantsSpecificSpells(): boolean {
		return this.uuids.length > 0;
	}
}

/**
 * The fields of a Grant Spells rule that code outside the rule reads. A prepared rule and plain rule
 * data both fit it.
 */
type GrantSpellsRuleData = { id: string; type?: string } & Partial<
	Pick<GrantSpellsRule, 'grantsNow' | 'uuids' | 'schools' | 'tiers' | 'utilityOnly'>
>;

export { GrantSpellsRule, type GrantSpellsRuleData };
