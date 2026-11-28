import {
	ChecklistMigrationBase,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';

const ENDURING_RAGE_RULES: RuleSource[] = [
	{
		type: 'dyingActionLimit',
		disabled: false,
		id: 'EnduRageDyingAct',
		identifier: '',
		label: 'Enduring Rage',
		predicate: { $and: ['self:dying'] },
		priority: 1,
		value: '2',
	},
];

/**
 * Give Enduring Rage the Dying action limit the pack already ships. Heroes now
 * get the Dying status at 0 HP, so a copy without the rule is limited to 1 action.
 */
class Migration101EnduringRageDyingLimit extends ChecklistMigrationBase {
	static override readonly version = 101;

	override readonly version = Migration101EnduringRageDyingLimit.version;

	override readonly title = 'Enduring Rage Dying actions';

	protected override readonly classIdentifier = 'berserker';

	protected override readonly passName = 'the Enduring Rage pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}Gf9B97Ch6gn0CeU0`,
			name: 'enduring rage',
			rules: ENDURING_RAGE_RULES,
		},
	];
}

export { Migration101EnduringRageDyingLimit };
