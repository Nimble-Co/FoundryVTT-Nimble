import {
	ChecklistMigrationBase,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';

const UNSTOPPABLE_FORCE_RULES: RuleSource[] = [
	{
		type: 'pendingWound',
		disabled: false,
		id: 'unstoppable-force-wounds',
		identifier: '',
		label: 'Unstoppable Force',
		predicate: { $and: ['self:dying', 'self:raging'] },
		priority: 1,
		change: 'lower',
		amount: '1',
		whenAmount: 0,
		choice: 'automatic',
		cause: 'dyingDamage',
		critical: 'any',
		onlyLastWound: false,
		watch: 'self',
		reach: 0,
		redirectTo: 'source',
		moveDistance: '',
		chargePoolIdentifier: '',
	},
];

/**
 * Give Unstoppable Force the pendingWound rule the pack now ships, so a
 * Berserker already in a world gains 1 Wound fewer from damage taken while
 * Dying and Raging.
 */
class Migration102UnstoppableForceWounds extends ChecklistMigrationBase {
	static override readonly version = 102;

	override readonly version = Migration102UnstoppableForceWounds.version;

	override readonly title = 'Unstoppable Force Wounds';

	protected override readonly classIdentifier = 'berserker';

	protected override readonly passName = 'the Unstoppable Force pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}sqxZQNNB9qeK8OQy`,
			name: 'unstoppable force',
			rules: UNSTOPPABLE_FORCE_RULES,
		},
	];
}

export { Migration102UnstoppableForceWounds };
