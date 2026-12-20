import type { ActionCostChange, CostChange, UseOptionPick } from '#types/useOption.d.ts';
import { ruleKey } from '#utils/actor/actorRules.js';
import { itemEffectOf } from '#utils/actor/itemEffectOf.js';
import { readsCastMana } from '#utils/cost/castManaCost.js';
import { resourceCostText } from '#utils/cost/resourceCostWords.js';
import { deliveryOfAttack } from '#utils/damage/attackDelivery.js';
import localize from '#utils/localize.js';
import { CASTER_TARGETS, type CasterTarget } from '#utils/spell/casterTarget.js';
import { isTieredSpell } from '#utils/spell/isTieredSpell.js';
import type { RuleItemTypes } from './_itemTypes.js';
import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';
import { ResourceCostRule, resourceCostFields } from './resourceCost.js';

const WORDS = 'NIMBLE.rules.useOption';

/** What an option goes into the dialog of. */
const USE_OPTION_TARGETS = ['spell', 'meleeWeapon'] as const;
type UseOptionTarget = (typeof USE_OPTION_TARGETS)[number];

const forSpells = (data: Record<string, unknown>) => (data.target ?? 'spell') === 'spell';

function schema() {
	const { fields } = foundry.data;

	return {
		target: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'spell',
			label: `${WORDS}.target.label`,
			hint: `${WORDS}.target.hint`,
			choices: () =>
				Object.fromEntries(
					USE_OPTION_TARGETS.map((target) => [target, `${WORDS}.target.choices.${target}`]),
				),
		}),
		...resourceCostFields(),
		chargePoolIdentifier: new fields.StringField(
			withWidget({
				// Not required, so the picker lists an empty choice for no pool.
				required: false,
				nullable: false,
				initial: '',
				label: `${WORDS}.chargePoolIdentifier.label`,
				hint: `${WORDS}.chargePoolIdentifier.hint`,
				widget: 'chargePoolPicker',
			}),
		),
		actionDelta: new fields.NumberField({
			required: true,
			nullable: false,
			initial: 0,
			integer: true,
			label: `${WORDS}.actionDelta.label`,
			hint: `${WORDS}.actionDelta.hint`,
		}),
		actionMinimum: new fields.NumberField(
			withWidget({
				required: true,
				nullable: false,
				initial: 0,
				min: 0,
				integer: true,
				label: `${WORDS}.actionMinimum.label`,
				hint: `${WORDS}.actionMinimum.hint`,
				showWhen: (data: Record<string, unknown>) => Number(data.actionDelta ?? 0) < 0,
			}),
		),
		effectId: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: `${WORDS}.effectId.label`,
				hint: `${WORDS}.effectId.hint`,
				widget: 'itemEffectPicker',
				recipient: () => 'self' as const,
			}),
		),
		// Spell only.
		tieredOnly: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.tieredOnly.label`,
				hint: `${WORDS}.tieredOnly.hint`,
				showWhen: forSpells,
			}),
		),
		singleTargetOnly: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.singleTargetOnly.label`,
				hint: `${WORDS}.singleTargetOnly.hint`,
				showWhen: forSpells,
			}),
		),
		schools: new fields.ArrayField(
			new fields.StringField({
				required: true,
				nullable: false,
				choices: () => CONFIG.NIMBLE.spellSchools,
			}),
			withWidget({
				required: true,
				nullable: false,
				initial: [] as string[],
				label: `${WORDS}.schools.label`,
				hint: `${WORDS}.schools.hint`,
				showWhen: forSpells,
			}),
		),
		spells: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false, initial: '' }),
			withWidget({
				required: true,
				nullable: false,
				initial: [] as string[],
				label: `${WORDS}.spells.label`,
				hint: `${WORDS}.spells.hint`,
				showWhen: forSpells,
			}),
		),
		rangePerMana: new fields.NumberField(
			withWidget({
				required: true,
				nullable: false,
				initial: 0,
				min: 0,
				integer: true,
				label: `${WORDS}.rangePerMana.label`,
				hint: `${WORDS}.rangePerMana.hint`,
				showWhen: forSpells,
			}),
		),
		cardNote: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '',
				label: `${WORDS}.cardNote.label`,
				hint: `${WORDS}.cardNote.hint`,
				showWhen: forSpells,
			}),
		),
		damageTypes: new fields.ArrayField(
			new fields.StringField({
				required: true,
				nullable: false,
				choices: () => CONFIG.NIMBLE.damageTypes,
			}),
			withWidget({
				required: true,
				nullable: false,
				initial: [] as string[],
				label: `${WORDS}.damageTypes.label`,
				hint: `${WORDS}.damageTypes.hint`,
				showWhen: forSpells,
			}),
		),
		manaDelta: new fields.NumberField(
			withWidget({
				required: true,
				nullable: false,
				initial: 0,
				integer: true,
				label: `${WORDS}.manaDelta.label`,
				hint: `${WORDS}.manaDelta.hint`,
				showWhen: forSpells,
			}),
		),
		manaMinimum: new fields.NumberField(
			withWidget({
				required: true,
				nullable: false,
				initial: 0,
				min: 0,
				integer: true,
				label: `${WORDS}.manaMinimum.label`,
				hint: `${WORDS}.manaMinimum.hint`,
				showWhen: (data: Record<string, unknown>) =>
					forSpells(data) && Number(data.manaDelta ?? 0) < 0,
			}),
		),
		freeCopy: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.freeCopy.label`,
				hint: `${WORDS}.freeCopy.hint`,
				showWhen: forSpells,
			}),
		),
		replacesSpellCost: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.replacesSpellCost.label`,
				hint: `${WORDS}.replacesSpellCost.hint`,
				showWhen: forSpells,
			}),
		),
		onlyCostOfGrantedSpells: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.onlyCostOfGrantedSpells.label`,
				hint: `${WORDS}.onlyCostOfGrantedSpells.hint`,
				showWhen: (data: Record<string, unknown>) =>
					forSpells(data) && data.replacesSpellCost === true,
			}),
		),
		casterTarget: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: 'none',
				label: `${WORDS}.casterTarget.label`,
				hint: `${WORDS}.casterTarget.hint`,
				choices: () =>
					Object.fromEntries(
						CASTER_TARGETS.map((choice) => [choice, `${WORDS}.casterTarget.choices.${choice}`]),
					),
				showWhen: forSpells,
			}),
		),
		manaSet: new fields.NumberField(
			withWidget({
				required: false,
				nullable: true,
				initial: null,
				min: 0,
				integer: true,
				label: `${WORDS}.manaSet.label`,
				hint: `${WORDS}.manaSet.hint`,
				showWhen: forSpells,
			}),
		),
		// Melee weapons only.
		picks: new fields.ArrayField(
			new fields.SchemaField({
				name: new fields.StringField({
					required: true,
					nullable: false,
					initial: '',
					label: `${WORDS}.picks.name.label`,
					hint: `${WORDS}.picks.name.hint`,
				}),
				damage: new fields.StringField(
					withWidget({
						required: true,
						nullable: false,
						blank: true,
						initial: '',
						label: `${WORDS}.picks.damage.label`,
						hint: `${WORDS}.picks.damage.hint`,
						widget: 'formula',
					}),
				),
				damageType: new fields.StringField({
					required: true,
					nullable: false,
					blank: true,
					initial: '',
					label: `${WORDS}.picks.damageType.label`,
					hint: `${WORDS}.picks.damageType.hint`,
					choices: () => CONFIG.NIMBLE.damageTypes,
				}),
				lowerArmorSteps: new fields.NumberField({
					required: true,
					nullable: false,
					initial: 0,
					min: 0,
					integer: true,
					label: `${WORDS}.picks.lowerArmorSteps.label`,
					hint: `${WORDS}.picks.lowerArmorSteps.hint`,
				}),
			}),
			withWidget({
				required: true,
				nullable: false,
				initial: [],
				label: `${WORDS}.picks.label`,
				hint: `${WORDS}.picks.hint`,
				showWhen: (data: Record<string, unknown>) => data.target === 'meleeWeapon',
			}) as unknown as never,
		),
		type: new fields.StringField({ required: true, nullable: false, initial: 'useOption' }),
	};
}

declare namespace UseOptionRule {
	type Schema = ResourceCostRule.Schema & ReturnType<typeof schema>;
}

/** The parts of a spell an option reads to decide whether it applies. */
interface OptionSpell {
	type?: string;
	identifier?: string;
	system?: {
		identifier?: string;
		tier?: number;
		school?: string;
		activation?: {
			acquireTargetsFromTemplate?: boolean;
			targets?: { count?: number };
		};
	};
}

/** The parts of a weapon an option reads to decide whether it applies. */
interface OptionWeapon {
	type?: string;
	actor?: { type?: string | null } | null;
	system?: {
		objectType?: string;
		activation?: Parameters<typeof deliveryOfAttack>[0];
	};
}

/**
 * An option the player can turn on in the dialog of another item, with its own cost and
 * change. It lives on the item that owns the option. Options that name the same Charge Pool
 * share its uses.
 */
class UseOptionRule extends ResourceCostRule<UseOptionRule.Schema> {
	static override description = `${WORDS}.description`;
	static override icon = 'fa-solid fa-list-check';

	static override itemTypes: RuleItemTypes = null;

	declare target: UseOptionTarget;

	declare chargePoolIdentifier: string;

	declare actionDelta: number;

	declare actionMinimum: number;

	/** An effect of the item that the user gains after a use with the option. */
	declare effectId: string;

	// Spell only.

	declare tieredOnly: boolean;

	declare singleTargetOnly: boolean;

	// `schools` is inferred from the schema's `choices`.

	/** Identifiers of the spells the option applies to. Empty is every spell. */
	declare spells: string[];

	/** Range added for each of the amount the option spends. */
	declare rangePerMana: number;

	/** A line on the card of the cast. `{amount}` is the amount the option spent. */
	declare cardNote: string;

	// `damageTypes` is inferred from the schema's `choices`.

	declare manaDelta: number;

	declare manaMinimum: number;

	declare freeCopy: boolean;

	/** The option's cost takes the place of the spell's own cost. */
	declare replacesSpellCost: boolean;

	/** On a Granted Spell of a grant on the same item, the option is the only cost of the cast. */
	declare onlyCostOfGrantedSpells: boolean;

	/** A cast with the option puts the caster in the targets of the card. */
	declare casterTarget: CasterTarget;

	/** The mana the spell costs at its own tier, with no upcast, or null for no change. */
	declare manaSet: number | null;

	// Melee weapons only.

	// `picks` is inferred from the schema: named picks that share the chosen amount.

	static override defineSchema(): UseOptionRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		} as UseOptionRule.Schema;
	}

	/** An option for melee weapons has no use without a pick: the rule does not build without one. */
	static override validateJoint(data: Record<string, unknown>): void {
		ResourceCostRule.validateJoint(data as never);
		const picks = Array.isArray(data.picks) ? data.picks : [];
		if (data.target === 'meleeWeapon' && picks.length === 0) {
			throw new Error(localize(`${WORDS}.meleeNeedsPick`));
		}
	}

	/** An amount that reads the mana the cast spends is worked out when the spell is cast. */
	protected override keepsAmountAsText(text: string): boolean {
		return super.keepsAmountAsText(text) || readsCastMana(text);
	}

	/**
	 * The cost words for a creature that does not own the option yet, such as a hero in the
	 * level-up window. Null for a cost whose amount the player chooses.
	 */
	costTextFor(actor: Parameters<NimbleBaseRule['resolveFormulaFor']>[1]): string | null {
		if (this.spendMode === 'variable') return null;
		const text = String(this.amount ?? '').trim();
		if (this.keepsAmountAsText(text)) return resourceCostText(this.kind, text);
		const amount = Number(this.resolveFormulaFor(text, actor) ?? 0);
		return resourceCostText(
			this.kind,
			Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0,
		);
	}

	/** The key of the option on the actor. */
	get key(): string {
		return ruleKey(this);
	}

	/** How the option changes the action cost, or null when it does not. */
	get actionCostChange(): ActionCostChange | null {
		return costChangeOf(this.actionDelta, this.actionMinimum);
	}

	/** How the option changes the mana cost of the spell, or null when it does not. */
	get manaChange(): CostChange | null {
		return costChangeOf(this.manaDelta, this.manaMinimum);
	}

	/** The effect the caster gains after a cast with the option, or null for none. */
	get effectAfterCast(): { itemUuid: string; effectId: string } | null {
		const item = this.item;
		const effectId = String(this.effectId ?? '').trim();
		if (!effectId || !item?.uuid || !itemEffectOf(item as never, effectId)) return null;
		return { itemUuid: item.uuid, effectId };
	}

	/** Whether the option goes into the cast dialog of this spell. */
	appliesToSpell(spell: OptionSpell | null | undefined): boolean {
		if (this.target !== 'spell' || spell?.type !== 'spell') return false;
		const system = spell.system ?? {};
		if (this.tieredOnly && !isTieredSpell(spell)) return false;
		if (this.singleTargetOnly && !isSingleTarget(system.activation)) return false;
		const schools = this.schools as string[];
		if (schools.length > 0 && !schools.includes(system.school ?? '')) return false;
		const identifier = spell.identifier || system.identifier || '';
		return this.spells.length === 0 || this.spells.includes(identifier);
	}

	/** The picks of a split option, keyed by their place in the list. Empty for other options. */
	get pickList(): Array<UseOptionPick & { key: string }> {
		if (this.spendMode !== 'variable') return [];
		return (this.picks ?? []).map((each, index) => ({
			key: String(index),
			name: String(each.name ?? ''),
			damage: String(each.damage ?? '').trim(),
			damageType: String(each.damageType ?? ''),
			lowerArmorSteps: Math.max(0, Math.trunc(Number(each.lowerArmorSteps) || 0)),
		}));
	}

	/** Whether the option goes into the activation dialog of this weapon. */
	appliesToWeapon(item: OptionWeapon | null | undefined): boolean {
		if (this.target !== 'meleeWeapon') return false;
		if (item?.type !== 'object' || item.system?.objectType !== 'weapon') return false;
		return deliveryOfAttack(item.system.activation, item.actor, item) === 'melee';
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['target', '"spell" | "meleeWeapon"'],
				['chargePoolIdentifier', 'string'],
				['actionDelta', 'number'],
				['actionMinimum', 'number'],
				['effectId', 'string'],
				['tieredOnly', 'boolean'],
				['singleTargetOnly', 'boolean'],
				['schools', 'string[]'],
				['spells', 'string[]'],
				['rangePerMana', 'number'],
				['cardNote', 'string'],
				['damageTypes', 'string[]'],
				['manaDelta', 'number'],
				['manaMinimum', 'number'],
				['freeCopy', 'boolean'],
				['replacesSpellCost', 'boolean'],
				['onlyCostOfGrantedSpells', 'boolean'],
				['casterTarget', '"none" | "target" | "advantage"'],
				['manaSet', 'number | null'],
				['picks', '{ name, damage, damageType, lowerArmorSteps }[]'],
			]),
		);
	}
}

function costChangeOf(delta: unknown, minimum: unknown): CostChange | null {
	const change = Math.trunc(Number(delta) || 0);
	if (change === 0) return null;
	return { delta: change, minimum: Math.max(0, Math.trunc(Number(minimum) || 0)) };
}

function isSingleTarget(
	activation: { acquireTargetsFromTemplate?: boolean; targets?: { count?: number } } | undefined,
): boolean {
	return !activation?.acquireTargetsFromTemplate && (activation?.targets?.count ?? 1) === 1;
}

export { UseOptionRule };
