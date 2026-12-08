import { NimbleBaseRule } from './base.js';

const WORDS = 'NIMBLE.rules.moreFeaturesToChoose';

function schema() {
	const { fields } = foundry.data;
	return {
		type: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'moreFeaturesToChoose',
		}),
		featureGroup: new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			label: `${WORDS}.featureGroup.label`,
			hint: `${WORDS}.featureGroup.hint`,
		}),
		forms: new fields.ArrayField(new fields.StringField({ required: true, nullable: false }), {
			required: true,
			nullable: false,
			initial: [],
			label: `${WORDS}.forms.label`,
			hint: `${WORDS}.forms.hint`,
		} as unknown as never),
		amount: new fields.StringField({
			required: true,
			nullable: false,
			initial: '1',
			label: `${WORDS}.amount.label`,
			hint: `${WORDS}.amount.hint`,
		}),
	};
}

declare namespace MoreFeaturesToChooseRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/** The Form whose Features to choose a rule can add to. */
export interface ChoosingActorTransform {
	/** The identifier of the item that gives the Form. */
	identifier: string;
	/** The feature group that the Form lets the player choose from, or empty. */
	group: string;
}

/**
 * Adds to how many features the player can choose in the forms that it names by their item's
 * identifier, or in the forms that let the player choose from its feature group.
 */
class MoreFeaturesToChooseRule extends NimbleBaseRule<MoreFeaturesToChooseRule.Schema> {
	static override group = 'grants';
	static override description = `${WORDS}.description`;
	static override icon = 'fa-solid fa-list-check';

	declare featureGroup: string;
	declare forms: string[];
	declare amount: string;

	static override defineSchema(): MoreFeaturesToChooseRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['featureGroup', 'string'],
				['forms', 'string[]'],
				['amount', 'formula'],
			]),
		);
	}

	/** What it adds to the number of `form`: 0 when it does not name that form or its group. */
	addedTo({ identifier, group }: ChoosingActorTransform): number {
		const ownGroup = this.featureGroup.trim();
		const named =
			(!!ownGroup && ownGroup === group) ||
			(!!identifier && this.forms.some((form) => form.trim() === identifier));
		if (!named || !this.test()) return 0;
		const value = Number(this.resolveFormula(this.amount.trim() || '0'));
		return Number.isFinite(value) ? Math.floor(value) : 0;
	}
}

export { MoreFeaturesToChooseRule };
