import {
	ChecklistMigrationBase,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';

const ENDURING_SOUL_RULES: RuleSource[] = [
	{
		type: 'initiativeHitDice',
		disabled: false,
		id: 'enduring-soul-initiative-hit-dice',
		identifier: '',
		label: 'Enduring Soul',
		predicate: {},
		priority: 1,
	},
];

const EMPOWERED_CONDUIT_RULES: RuleSource[] = [
	{
		type: 'modifyPool',
		disabled: false,
		id: 'empowered-conduit-initiative-regain',
		identifier: '',
		label: 'Empowered Conduit: regain 1 charge of Searing Light when you roll Initiative',
		predicate: {},
		priority: 1,
		poolType: 'charge',
		poolIdentifier: 'searing-light',
		dieSize: null,
		maxDelta: null,
		addRefills: [
			{ trigger: 'onInitiativeRolled', mode: 'add', value: '1', temporary: true, predicate: {} },
		],
	},
];

/**
 * Brings existing copies up to what the pack now ships: Enduring Soul gives
 * Temporary Hit Dice when you roll Initiative, and Empowered Conduit regains a
 * temporary use of Searing Light. A rule is added only while the item does not
 * carry it.
 */
class Migration115TemporaryGrants extends ChecklistMigrationBase {
	static override readonly version = 115;

	override readonly version = Migration115TemporaryGrants.version;

	override readonly title = 'Temporary Grants';

	protected override readonly classIdentifier = 'zephyr';

	protected override readonly passName = 'the Temporary Grants pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}QMLGOq2QjylZDCrK`,
			name: 'enduring soul',
			rules: ENDURING_SOUL_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}jE4ehCQp1pkASqaa`,
			name: 'empowered conduit',
			classIdentifier: 'shepherd',
			rules: EMPOWERED_CONDUIT_RULES,
		},
	];
}

export { Migration115TemporaryGrants };
