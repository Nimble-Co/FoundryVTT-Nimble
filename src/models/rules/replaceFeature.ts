import type { RuleItemTypes } from './_itemTypes.js';
import { NimbleBaseRule } from './base.js';

function schema() {
	const { fields } = foundry.data;

	return {
		feature: new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			label: 'NIMBLE.rules.replaceFeature.feature.label',
			hint: 'NIMBLE.rules.replaceFeature.feature.hint',
		}),
		type: new fields.StringField({ required: true, nullable: false, initial: 'replaceFeature' }),
	};
}

declare namespace ReplaceFeatureRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * Names, by identifier, a feature of the hero that this feature replaces. The replace step in data
 * preparation (`prepareReplaced`) reads the stored rule before the actor's tags exist, so the rule
 * has no predicate and does nothing when it runs.
 */
class ReplaceFeatureRule extends NimbleBaseRule<ReplaceFeatureRule.Schema> {
	static override worksOnEffects = false;
	static override itemTypes: RuleItemTypes = ['feature'];
	static override usesPredicate = false;

	static override group = 'grants';
	static override description = 'NIMBLE.rules.replaceFeature.description';
	static override icon = 'fa-solid fa-right-left';

	declare feature: string;

	static override defineSchema(): ReplaceFeatureRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(new Map([['feature', 'string']]));
	}
}

export { ReplaceFeatureRule };
