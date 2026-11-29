import {
	ChecklistMigrationBase,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';

/** The Safe Rest use and the level it adds to a skill check. */
const ATTUNED_TO_NATURE_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'W3lPYk3LB8RsEdHq',
		identifier: 'attuned-to-nature',
		label: 'Attuned to Nature (1/Safe Rest)',
		predicate: {},
		priority: 1,
		scope: 'item',
		max: '1',
		dieSize: null,
		initial: 'max',
		hidden: false,
		showAsResource: false,
		recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '1' }],
	},
	{
		type: 'changeResult',
		disabled: false,
		id: '3miahcYQ5KJyW44I',
		identifier: '',
		label: 'Attuned to Nature',
		predicate: {},
		priority: 2,
		suppressActivationCard: 'auto',
		rolls: ['skillCheck'],
		saves: [],
		skills: [],
		abilities: [],
		usedBy: 'roller',
		reach: 0,
		relatedStat: '',
		change: 'add',
		formula: '@level',
		onlyIfLower: false,
		otherCreature: {},
		outcome: 'always',
		attackDelivery: 'any',
		chargePoolIdentifier: 'attuned-to-nature',
		chargeCost: 1,
		manaCost: 0,
		woundCost: 0,
		heroicReaction: '',
		actionCost: 0,
		cardHint: '',
		cardHintWhen: {},
	},
];

/** Gives existing Attuned to Nature copies their Safe Rest use and the level they add to a skill check. */
class Migration110AttunedToNature extends ChecklistMigrationBase {
	static override readonly version = 110;

	override readonly version = Migration110AttunedToNature.version;

	override readonly title = 'Stormshifter Attuned to Nature';

	protected override readonly classIdentifier = 'stormshifter';

	protected override readonly passName = 'the Attuned to Nature pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}IIfNz9bjkdM9b1Gg`,
			name: 'attuned to nature',
			rules: ATTUNED_TO_NATURE_RULES,
		},
	];
}

export { Migration110AttunedToNature };
