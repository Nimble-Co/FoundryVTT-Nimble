import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { PredicateField } from '../fields/PredicateField.js';
import { poolModeChoices, poolTriggerChoices } from './_poolChoices.js';
import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

const CHARGE_POOL_SCOPES = [...ChargePoolRuleConfig.scopes];
const CHARGE_POOL_DIE_SIZES = [...ChargePoolRuleConfig.dieSizes];
const CHARGE_POOL_INITIAL_VALUES = [...ChargePoolRuleConfig.initialModes];
const CHARGE_RECOVERY_TRIGGERS = poolTriggerChoices(ChargePoolRuleConfig.recoveryTriggers);
const CHARGE_RECOVERY_MODES = poolModeChoices(ChargePoolRuleConfig.recoveryModes);

function schema() {
	const { fields } = foundry.data;

	return {
		scope: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'item',
			label: 'NIMBLE.rules.chargePool.scope.label',
			hint: 'NIMBLE.rules.chargePool.scope.hint',
			choices: CHARGE_POOL_SCOPES,
		}),
		max: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '1',
				label: 'NIMBLE.rules.chargePool.max.label',
				hint: 'NIMBLE.rules.chargePool.max.hint',
				widget: 'formula',
			}),
		),
		dieSize: new fields.StringField({
			required: false,
			nullable: true,
			initial: null,
			label: 'NIMBLE.rules.chargePool.dieSize.label',
			hint: 'NIMBLE.rules.chargePool.dieSize.hint',
			choices: CHARGE_POOL_DIE_SIZES,
		}),
		initial: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'max',
			label: 'NIMBLE.rules.chargePool.initial.label',
			hint: 'NIMBLE.rules.chargePool.initial.hint',
			choices: CHARGE_POOL_INITIAL_VALUES,
		}),
		hidden: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.chargePool.hidden.label',
			hint: 'NIMBLE.rules.chargePool.hidden.hint',
		}),
		showAsResource: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.chargePool.showAsResource.label',
			hint: 'NIMBLE.rules.chargePool.showAsResource.hint',
		}),
		hideMax: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.chargePool.hideMax.label',
			hint: 'NIMBLE.rules.chargePool.hideMax.hint',
		}),
		spentByFeaturesOnly: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: 'NIMBLE.rules.chargePool.spentByFeaturesOnly.label',
			hint: 'NIMBLE.rules.chargePool.spentByFeaturesOnly.hint',
		}),
		recoveries: new fields.ArrayField(
			new fields.SchemaField({
				trigger: new fields.StringField({
					required: true,
					nullable: false,
					initial: 'safeRest',
					label: 'NIMBLE.rules.chargePool.recoveries.trigger.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.trigger.hint',
					choices: CHARGE_RECOVERY_TRIGGERS,
				}),
				mode: new fields.StringField({
					required: true,
					nullable: false,
					initial: 'add',
					label: 'NIMBLE.rules.chargePool.recoveries.mode.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.mode.hint',
					choices: CHARGE_RECOVERY_MODES,
				}),
				value: new fields.StringField(
					withWidget({
						required: true,
						nullable: false,
						initial: '1',
						label: 'NIMBLE.rules.chargePool.recoveries.value.label',
						hint: 'NIMBLE.rules.chargePool.recoveries.value.hint',
						widget: 'formula',
					}),
				),
				temporary: new fields.BooleanField({
					required: false,
					nullable: false,
					initial: false,
					label: 'NIMBLE.rules.chargePool.recoveries.temporary.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.temporary.hint',
				}),
				notWhenSpent: new fields.BooleanField({
					required: false,
					nullable: false,
					initial: false,
					label: 'NIMBLE.rules.chargePool.recoveries.notWhenSpent.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.notWhenSpent.hint',
				}),
				needsFeatureEffects: new fields.BooleanField({
					required: false,
					nullable: false,
					initial: false,
					label: 'NIMBLE.rules.chargePool.recoveries.needsFeatureEffects.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.needsFeatureEffects.hint',
				}),
				// Cast: PredicateField's constructor typing does not accept label/hint.
				predicate: new PredicateField({
					label: 'NIMBLE.rules.chargePool.recoveries.predicate.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.predicate.hint',
				} as unknown as never),
			}),
			{
				required: true,
				nullable: false,
				initial: [],
				label: 'NIMBLE.rules.chargePool.recoveries.label',
				hint: 'NIMBLE.rules.chargePool.recoveries.hint',
			} as unknown as never,
		),
		type: new fields.StringField({ required: true, nullable: false, initial: 'chargePool' }),
	};
}

declare namespace ChargePoolRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

class ChargePoolRule extends NimbleBaseRule<ChargePoolRule.Schema> {
	static override worksOnEffects = false;

	static override worksWhileNotEquipped = true;

	static override group = 'resource';
	static override description = 'NIMBLE.rules.chargePool.description';
	static override icon = 'fa-solid fa-battery-three-quarters';

	declare scope: (typeof ChargePoolRuleConfig.scopes)[number];

	declare max: string;

	declare dieSize: (typeof ChargePoolRuleConfig.dieSizes)[number] | null;

	declare initial: (typeof ChargePoolRuleConfig.initialModes)[number];

	/**
	 * A hidden pool is tracked, recovered, validated and spent exactly like a
	 * visible one; it is only left out of the sheet readouts. Use it for a pool
	 * that exists to rate-limit or gate a feature rather than to be managed by
	 * the player, so it does not read as a second budget next to the pool the
	 * player actually spends.
	 */
	declare hidden: boolean;

	/**
	 * Promotes the pool to the sheet header, where the player's standing
	 * resources are read at a glance, in addition to its badge on the item that
	 * grants it. Set it for a pool the player spends and plans around, and leave
	 * it clear for one they only glance at when using the feature it belongs to.
	 *
	 * `hidden` wins: a pool that opts out of the readouts entirely never reaches
	 * the header, whatever this says.
	 */
	declare showAsResource: boolean;

	/** Leaves the pool out of the roll window's generic spend row. */
	declare spentByFeaturesOnly: boolean;

	static override defineSchema(): ChargePoolRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['scope', '"item" | "actor"'],
				['max', 'string'],
				['dieSize', '"d4" | "d6" | "d8" | "d10" | "d12" | "d20" | null'],
				['initial', '"max" | "zero"'],
				['hidden', 'boolean'],
				['showAsResource', 'boolean'],
				['spentByFeaturesOnly', 'boolean'],
				[
					'recoveries',
					'Array<{ trigger: string; mode: string; value: string; predicate: object }>',
				],
			]),
		);
	}
}

export { ChargePoolRule };
