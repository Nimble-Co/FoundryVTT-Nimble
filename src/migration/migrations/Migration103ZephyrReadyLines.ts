import {
	ChecklistMigrationBase,
	type EffectSource,
	FEATURE_PREFIX,
	type FeatureSpec,
	type ItemEffectSource,
	type RuleSource,
} from '../ChecklistMigrationBase.js';

const UNYIELDING_RESOLVE_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'DhU4XgaOzyx7J3Sd',
		identifier: 'unyielding-resolve',
		label: 'Unyielding Resolve (1/encounter)',
		predicate: {},
		priority: 1,
		scope: 'item',
		max: '1',
		dieSize: null,
		initial: 'max',
		hidden: false,
		showAsResource: false,
		recoveries: [
			{
				trigger: 'encounterEnd',
				mode: 'refresh',
				value: '1',
			},
		],
	},
	{
		type: 'modifyPool',
		disabled: false,
		id: 'oVwgP4FmErxTM1cH',
		identifier: '',
		label: 'Unyielding Resolve (2/encounter)',
		predicate: {
			level: {
				min: 10,
			},
		},
		priority: 2,
		poolType: 'charge',
		poolIdentifier: 'unyielding-resolve',
		dieSize: null,
		maxDelta: '1',
	},
	{
		type: 'modifyPool',
		disabled: false,
		id: 'ho4PAAANvkYfQv9N',
		identifier: '',
		label: 'Unyielding Resolve (3/encounter)',
		predicate: {
			level: {
				min: 17,
			},
		},
		priority: 3,
		poolType: 'charge',
		poolIdentifier: 'unyielding-resolve',
		dieSize: null,
		maxDelta: '1',
	},
	{
		type: 'pendingWound',
		disabled: false,
		id: 'omBbjl2y4y5qtO2o',
		identifier: '',
		label: 'Unyielding Resolve',
		predicate: {},
		priority: 4,
		change: 'negate',
		amount: '1',
		whenAmount: 0,
		choice: 'automatic',
		cause: 'any',
		critical: 'any',
		onlyLastWound: false,
		watch: 'self',
		reach: 0,
		redirectTo: 'source',
		moveDistance: '',
		chargePoolIdentifier: 'unyielding-resolve',
	},
	{
		type: 'pendingWound',
		disabled: false,
		id: 'SoJGr297EYx8ZXnd',
		identifier: '',
		label: 'Unyielding Resolve',
		predicate: {
			level: {
				min: 10,
			},
		},
		priority: 5,
		change: 'negate',
		amount: '1',
		whenAmount: 0,
		choice: 'automatic',
		cause: 'any',
		critical: 'any',
		onlyLastWound: false,
		watch: 'self',
		reach: 0,
		redirectTo: 'source',
		moveDistance: '',
		chargePoolIdentifier: 'unyielding-resolve',
	},
	{
		type: 'pendingWound',
		disabled: false,
		id: '1mof4efXgMxhV8az',
		identifier: '',
		label: 'Unyielding Resolve',
		predicate: {
			level: {
				min: 17,
			},
		},
		priority: 6,
		change: 'negate',
		amount: '1',
		whenAmount: 0,
		choice: 'automatic',
		cause: 'any',
		critical: 'any',
		onlyLastWound: false,
		watch: 'self',
		reach: 0,
		redirectTo: 'source',
		moveDistance: '',
		chargePoolIdentifier: 'unyielding-resolve',
	},
	{
		type: 'applyCondition',
		disabled: false,
		id: '24Qo4YXgInJMnyIL',
		identifier: '',
		label: 'Unyielding Resolve',
		predicate: {
			level: {
				min: 17,
			},
		},
		priority: 7,
		condition: '',
		trigger: 'onDying',
		effectId: '36a4sMzMJ5xu09kc',
		wounds: 0,
	},
];

const UNYIELDING_RESOLVE_EFFECTS: ItemEffectSource[] = [
	{
		_id: '36a4sMzMJ5xu09kc',
		name: 'Unyielding Resolve (Dying)',
		img: 'icons/magic/earth/strike-fist-stone.webp',
		type: 'nimble',
		system: {
			changes: [
				{
					key: 'system.savingThrows.strength.defaultRollMode',
					type: 'add',
					value: '1',
					phase: 'initial',
					priority: null,
				},
			],
			rules: [],
			lastsUntil: [
				{
					kind: 'event',
					boundary: null,
					clock: null,
					span: null,
					value: null,
					units: null,
					who: 'holder',
					event: 'healed',
					effectName: '',
				},
			],
			escape: {
				dc: '',
				saves: ['strength', 'dexterity'],
			},
			tempHp: null,
			minor: false,
		},
		description: '',
		disabled: false,
		origin: null,
		transfer: false,
		statuses: [],
		flags: {},
		folder: null,
	},
];

const WINDBORNE_RULES: RuleSource[] = [
	{
		type: 'maxActionBonus',
		disabled: false,
		id: 'A98MzEdxuVdZ7JzX',
		identifier: '',
		label: 'Windborne',
		predicate: {},
		priority: 2,
		value: '1',
	},
	{
		type: 'dyingActionLimit',
		disabled: false,
		id: 'B51Dd6Vc5SYBEldz',
		identifier: '',
		label: 'Windborne',
		predicate: {
			$and: ['self:dying'],
		},
		priority: 3,
		value: '2',
	},
];

const AIRSHIFT_RULES: RuleSource[] = [
	{
		type: 'grantMovement',
		disabled: false,
		id: 'FN1XdtXNMPqAXiuF',
		identifier: '',
		label: 'Airshift',
		predicate: {},
		priority: 1,
		mode: 'climb',
		speed: '@attributes.movement.walk',
	},
	{
		type: 'grantMovement',
		disabled: false,
		id: '3XRcNWc0fZ581jIB',
		identifier: '',
		label: 'Airshift',
		predicate: {},
		priority: 2,
		mode: 'swim',
		speed: '@attributes.movement.walk',
	},
];

const VITAL_REJUVENATION_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'gb32enswFwTjT7fX',
		identifier: 'vital-rejuvenation-use',
		label: 'Vital Rejuvenation (1/turn)',
		predicate: {},
		priority: 1,
		scope: 'item',
		max: '1',
		dieSize: null,
		initial: 'max',
		recoveries: [
			{
				trigger: 'onAnyTurnStart',
				mode: 'refresh',
				value: '1',
			},
			{
				trigger: 'encounterEnd',
				mode: 'refresh',
				value: '1',
			},
		],
	},
	{
		type: 'chargeConsumer',
		disabled: false,
		id: 'wZ8Qz8IpCRMRz5Ka',
		identifier: '',
		label: '',
		predicate: {},
		priority: 2,
		poolIdentifier: 'vital-rejuvenation-use',
		poolScope: 'item',
		cost: '1',
	},
];

const VITAL_REJUVENATION_STEPS: EffectSource[] = [
	{
		id: 'eHCk7FeRvH4SUele',
		type: 'healing',
		healingType: 'healing',
		formula: '@strength',
		parentContext: null,
		parentNode: null,
	},
];

const CHAIN_REACTION_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'dHRZHeDFHzMGL3ZD',
		identifier: 'chain-reaction-use',
		label: 'Chain Reaction (1/turn)',
		predicate: {},
		priority: 1,
		scope: 'item',
		max: '1',
		dieSize: null,
		initial: 'max',
		recoveries: [
			{
				trigger: 'onAnyTurnStart',
				mode: 'refresh',
				value: '1',
			},
			{
				trigger: 'encounterEnd',
				mode: 'refresh',
				value: '1',
			},
		],
	},
	{
		type: 'chargeConsumer',
		disabled: false,
		id: 'F2gyjniYpMBoCO0W',
		identifier: '',
		label: '',
		predicate: {},
		priority: 2,
		poolIdentifier: 'chain-reaction-use',
		poolScope: 'item',
		cost: '1',
	},
];

const CHAIN_REACTION_STEPS: EffectSource[] = [
	{
		id: 'X8SivsTMS2nZnLrO',
		type: 'damage',
		damageType: 'fire',
		formula: '@strength + @attributes.wounds.value',
		canCrit: false,
		canMiss: false,
		parentContext: null,
		parentNode: null,
		on: {
			hit: [
				{
					id: 'eSbWKBCo8IrKLsA6',
					type: 'damageOutcome',
					outcome: 'fullDamage',
					parentContext: 'hit',
					parentNode: 'X8SivsTMS2nZnLrO',
				},
			],
		},
	},
];

const KINETIC_BARRAGE_RULES: RuleSource[] = [
	{
		type: 'useItemFree',
		disabled: false,
		id: 'lZGHVtIgI2rnICQY',
		identifier: '',
		label: 'Kinetic Barrage',
		predicate: {},
		priority: 1,
		itemIdentifier: 'kinetic-barrage',
		triggers: ['onMiss'],
		freeOf: ['uses'],
	},
];

const KINETIC_BARRAGE_STEPS: EffectSource[] = [
	{
		id: 'fkwaEWnr1rhluirL',
		type: 'applyEffect',
		effectId: 'ukNIMqWwRgmAoIit',
		recipient: 'self',
		tempHealingNodeId: null,
		parentContext: null,
		parentNode: null,
	},
];

const KINETIC_BARRAGE_EFFECTS: ItemEffectSource[] = [
	{
		_id: 'ukNIMqWwRgmAoIit',
		name: 'Kinetic Barrage',
		img: 'icons/skills/melee/strikes-sword-triple-gray.webp',
		type: 'nimble',
		system: {
			changes: [],
			rules: [
				{
					type: 'damageBonus',
					disabled: false,
					id: 'T28usPN5OMmTIFJY',
					identifier: '',
					label: 'Kinetic Barrage',
					predicate: {},
					priority: 1,
					value: '@stacks * @strength',
					damageType: '',
					delivery: 'any',
					source: 'any',
					itemIdentifier: '',
				},
			],
			lastsUntil: [
				{
					kind: 'event',
					boundary: null,
					clock: null,
					span: null,
					value: null,
					units: null,
					who: null,
					event: 'combatEnd',
					effectName: '',
				},
			],
			escape: {
				dc: '',
				saves: ['strength', 'dexterity'],
			},
			tempHp: null,
			minor: false,
			stacks: {
				on: true,
				count: 1,
				at: null,
				effectId: '',
			},
		},
		description: '',
		disabled: false,
		origin: null,
		transfer: false,
		statuses: [],
		flags: {},
		folder: null,
	},
];

const FEATURES: FeatureSpec[] = [
	{
		sourceId: `${FEATURE_PREFIX}3RNQ47E4FPz1LDKf`,
		name: 'unyielding resolve',
		rules: UNYIELDING_RESOLVE_RULES,
		itemEffects: UNYIELDING_RESOLVE_EFFECTS,
	},
	{ sourceId: `${FEATURE_PREFIX}v4ihiCbIfuwNmx4v`, name: 'windborne', rules: WINDBORNE_RULES },
	{ sourceId: `${FEATURE_PREFIX}q86gOesWsiQMPABO`, name: 'airshift', rules: AIRSHIFT_RULES },
	{
		sourceId: `${FEATURE_PREFIX}DcvGC1RNSySZh5lu`,
		name: 'vital rejuvenation',
		rules: VITAL_REJUVENATION_RULES,
		steps: VITAL_REJUVENATION_STEPS,
	},
	{
		sourceId: `${FEATURE_PREFIX}EMPIYM1CZ5uYwb6U`,
		name: 'chain reaction',
		rules: CHAIN_REACTION_RULES,
		steps: CHAIN_REACTION_STEPS,
	},
	{
		sourceId: `${FEATURE_PREFIX}YuUqO7VsY4XfgciQ`,
		name: 'kinetic barrage',
		rules: KINETIC_BARRAGE_RULES,
		steps: KINETIC_BARRAGE_STEPS,
		itemEffects: KINETIC_BARRAGE_EFFECTS,
	},
];

/**
 * Gives existing copies of six Zephyr features the rules, card steps and effects the pack now
 * ships: Unyielding Resolve negates Wounds and gives the level 17 Dying advantage, Windborne
 * gives an action and a Dying limit, Airshift gives climb and swim, Vital Rejuvenation and
 * Chain Reaction are free 1/turn uses, and Kinetic Barrage stacks damage on a miss.
 */
class Migration103ZephyrReadyLines extends ChecklistMigrationBase {
	static override readonly version = 103;

	override readonly version = Migration103ZephyrReadyLines.version;

	override readonly title = 'Zephyr: Unyielding Resolve, Windborne, Airshift and three more';

	protected override readonly classIdentifier = 'zephyr';

	protected override readonly passName = 'the Zephyr ready lines';

	protected override readonly features: FeatureSpec[] = FEATURES;
}

export { Migration103ZephyrReadyLines };
