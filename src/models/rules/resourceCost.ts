import type {
	ResourceCost,
	ResourceCostKind,
	UsingBeyondWhatYouHave,
} from '#types/resourceCost.d.ts';
import { AMOUNT_COST_KINDS, RESOURCE_COST_KINDS } from '../../utils/cost/resourceCost.js';
import { shownItemName } from '../../utils/documents/shownItemName.js';
import { type RuleItemTypes, USABLE_ITEM_TYPES } from './_itemTypes.js';
import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

const RESOURCE_COST_SPEND_MODES = ['fixed', 'variable'] as const;

/** Not Allowed, Allowed, then the consequences a class spell pool offers. */
function beyondChoices(): Record<string, string> {
	const consequences = Object.entries(CONFIG.NIMBLE?.overdraftConsequences ?? {}).filter(
		([key]) => key !== '',
	);
	return {
		notAllowed: 'NIMBLE.rules.resourceCost.beyond.choices.notAllowed',
		allowed: 'NIMBLE.rules.resourceCost.beyond.choices.allowed',
		...Object.fromEntries(consequences),
	};
}

const isHitDice = (data: Record<string, unknown>) => data.kind === 'hitDice';
const isVariable = (data: Record<string, unknown>) =>
	data.spendMode === 'variable' && !isHitDice(data);

/**
 * The fields of one cost: resource, spend mode, amount, minimum, maximum and beyond. `kinds`
 * lists the resources the cost offers.
 */
function resourceCostFields(kinds: readonly string[] = AMOUNT_COST_KINDS) {
	const { fields } = foundry.data;

	return {
		kind: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'mana',
			label: 'NIMBLE.rules.resourceCost.kind.label',
			hint: 'NIMBLE.rules.resourceCost.kind.hint',
			choices: () =>
				Object.fromEntries(
					kinds.map((kind) => [kind, `NIMBLE.rules.resourceCost.kind.choices.${kind}`]),
				),
		}),
		spendMode: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: 'fixed',
				label: 'NIMBLE.rules.resourceCost.spendMode.label',
				hint: 'NIMBLE.rules.resourceCost.spendMode.hint',
				choices: () =>
					Object.fromEntries(
						RESOURCE_COST_SPEND_MODES.map((mode) => [
							mode,
							`NIMBLE.rules.resourceCost.spendMode.choices.${mode}`,
						]),
					),
				showWhen: (data: Record<string, unknown>) => !isHitDice(data),
			}),
		),
		amount: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '1',
				label: 'NIMBLE.rules.resourceCost.amount.label',
				hint: 'NIMBLE.rules.resourceCost.amount.hint',
				widget: 'formula',
				showWhen: (data: Record<string, unknown>) => !isVariable(data) && !isHitDice(data),
			}),
		),
		min: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '1',
				label: 'NIMBLE.rules.resourceCost.min.label',
				hint: 'NIMBLE.rules.resourceCost.min.hint',
				widget: 'formula',
				showWhen: isVariable,
			}),
		),
		max: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '1',
				label: 'NIMBLE.rules.resourceCost.max.label',
				hint: 'NIMBLE.rules.resourceCost.max.hint',
				widget: 'formula',
				showWhen: isVariable,
			}),
		),
		beyond: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: 'notAllowed',
				label: 'NIMBLE.rules.resourceCost.beyond.label',
				hint: 'NIMBLE.rules.resourceCost.beyond.hint',
				choices: beyondChoices,
				showWhen: (data: Record<string, unknown>) => !isHitDice(data),
			}),
		),
	};
}

/** The Hit Dice fields: the least and the most dice, and the Field Rest maximize rules. */
function hitDiceFields() {
	const { fields } = foundry.data;

	return {
		hitDiceMin: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '1',
				label: 'NIMBLE.rules.resourceCost.hitDiceMin.label',
				hint: 'NIMBLE.rules.resourceCost.hitDiceMin.hint',
				widget: 'formula',
				showWhen: isHitDice,
			}),
		),
		hitDiceMax: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: 'NIMBLE.rules.resourceCost.hitDiceMax.label',
				hint: 'NIMBLE.rules.resourceCost.hitDiceMax.hint',
				widget: 'formula',
				showWhen: isHitDice,
			}),
		),
		fieldRestMaximize: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: 'NIMBLE.rules.resourceCost.fieldRestMaximize.label',
				hint: 'NIMBLE.rules.resourceCost.fieldRestMaximize.hint',
				showWhen: isHitDice,
			}),
		),
	};
}

function schema() {
	const { fields } = foundry.data;

	return {
		...resourceCostFields(RESOURCE_COST_KINDS),
		...hitDiceFields(),
		type: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'resourceCost',
		}),
	};
}

declare namespace ResourceCostRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/** What one use of its item costs in mana, HP, temp HP, Wounds or Hit Dice. */
class ResourceCostRule<
	TSchema extends ResourceCostRule.Schema = ResourceCostRule.Schema,
> extends NimbleBaseRule<TSchema> {
	static override worksOnEffects = false;

	static override group = 'resource';
	static override description = 'NIMBLE.rules.resourceCost.description';
	static override icon = 'fa-solid fa-hand-holding-droplet';

	static override itemTypes: RuleItemTypes = USABLE_ITEM_TYPES;

	declare kind: ResourceCostKind;

	declare spendMode: (typeof RESOURCE_COST_SPEND_MODES)[number];

	/** A number, a formula or a roll such as `1d4`. Fixed mode only. */
	declare amount: string;

	/** The least a variable cost takes, as a formula. */
	declare min: string;

	/** The most a variable cost takes, as a formula. */
	declare max: string;

	/** What a use that needs more than the creature has does. */
	declare beyond: UsingBeyondWhatYouHave;

	/** The least Hit Dice a use spends, as a formula. Hit Dice kind only. */
	declare hitDiceMin: string;

	/** The most Hit Dice a use spends, as a formula; empty for all the hero has. */
	declare hitDiceMax: string;

	/** The Hit Dice roll uses the Field Rest maximize rules (Odd Constitution). */
	declare fieldRestMaximize: boolean;

	static override defineSchema(): ResourceCostRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	/**
	 * The cost of one use, for the cost ledger, with its formulas read now. A roll stays as
	 * text, to be rolled when the item is used.
	 */
	get resourceCost(): ResourceCost {
		const cost = {
			kind: this.kind,
			beyond: this.beyond ?? 'notAllowed',
			source: shownItemName(this.parentItem),
			id: this.id,
		};
		if (this.kind === 'hitDice') {
			const min = this.#amountOf(this.hitDiceMin ?? '1');
			const max = String(this.hitDiceMax ?? '').trim();
			return {
				...cost,
				beyond: 'notAllowed',
				amount: min,
				spend: { mode: 'variable', min: String(min), max: max && String(this.#amountOf(max)) },
				fieldRestMaximize: this.fieldRestMaximize === true,
			};
		}
		if (this.spendMode === 'variable') {
			const min = this.#amountOf(this.min);
			return {
				...cost,
				amount: min,
				spend: { mode: 'variable', min: String(min), max: String(this.#amountOf(this.max)) },
			};
		}
		const text = String(this.amount ?? '').trim();
		if (this.keepsAmountAsText(text)) {
			return { ...cost, amount: this.withStacks(text), spend: { mode: 'fixed' } };
		}
		return { ...cost, amount: this.#amountOf(text), spend: { mode: 'fixed' } };
	}

	/** An amount kept as text to work out at the use, such as a roll. */
	protected keepsAmountAsText(text: string): boolean {
		return this.isDiceExpression(text);
	}

	#amountOf(formula: string): number {
		const amount = Number(this.resolveFormula(String(formula ?? '').trim()) ?? 0);
		return Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
	}

	override tooltipInfo(props?: Map<string, string>): string {
		return super.tooltipInfo(
			new Map([
				[
					'kind',
					props
						? '"mana" | "hp" | "tempHp" | "wounds"'
						: '"mana" | "hp" | "tempHp" | "wounds" | "hitDice"',
				],
				['spendMode', '"fixed" | "variable"'],
				['amount', 'string'],
				['min', 'string'],
				['max', 'string'],
				['beyond', '"notAllowed" | "allowed" | "halfMaxHpDamage"'],
				// A Use Option passes its own fields; it has no Hit Dice kind.
				...(props ?? [
					['hitDiceMin', 'string'],
					['hitDiceMax', 'string'],
					['fieldRestMaximize', 'boolean'],
				]),
			]),
		);
	}
}

export { ResourceCostRule, resourceCostFields };
