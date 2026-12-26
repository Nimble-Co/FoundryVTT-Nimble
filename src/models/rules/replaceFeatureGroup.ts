import { NimbleBaseRule } from './base.js';

const WORDS = 'NIMBLE.rules.replaceFeatureGroup';

function schema() {
	const { fields } = foundry.data;

	return {
		group: new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			label: `${WORDS}.group.label`,
			hint: `${WORDS}.group.hint`,
		}),
		groups: new fields.ArrayField(
			new fields.StringField({ required: true, nullable: false, initial: '' }),
			{
				required: true,
				nullable: false,
				initial: [],
				label: `${WORDS}.groups.label`,
				hint: `${WORDS}.groups.hint`,
			},
		),
		type: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'replaceFeatureGroup',
		}),
	};
}

declare namespace ReplaceFeatureGroupRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * Where a level-up option lets the hero choose from `group`, the hero chooses from `groups`
 * instead, at the level-up and in the option swap. `featureGroupReplacementsOf` reads it; a
 * label, when set, is the words of the option.
 */
class ReplaceFeatureGroupRule extends NimbleBaseRule<ReplaceFeatureGroupRule.Schema> {
	static override group = 'grants';
	static override description = `${WORDS}.description`;
	static override icon = 'fa-solid fa-shuffle';

	declare group: string;
	declare groups: string[];

	static override defineSchema(): ReplaceFeatureGroupRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['group', 'string'],
				['groups', 'string[]'],
			]),
		);
	}
}

export { ReplaceFeatureGroupRule };
