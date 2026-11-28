import {
	ChecklistMigrationBase,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';

const COURAGE_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'GNDXqC0IEVacCnUh',
		identifier: 'courage',
		label: 'Courage! (1/encounter)',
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
		type: 'wouldDropToZero',
		disabled: false,
		id: 'qJtQZWYf2fQn8lW8',
		identifier: '',
		label: 'Courage!',
		predicate: {},
		priority: 1,
		response: 'floor',
		choice: 'automatic',
		woundInstead: '',
		moveDistance: '',
		moveDirection: 'any',
		onlyAttack: false,
		chargePoolIdentifier: 'courage',
		watch: 'self',
		reach: 0,
	},
	{
		type: 'wouldDropToZero',
		disabled: false,
		id: 'YojCKjLArl1LkFpB',
		identifier: '',
		label: 'Courage!',
		predicate: {},
		priority: 1,
		response: 'floor',
		choice: 'automatic',
		woundInstead: '',
		moveDistance: '',
		moveDirection: 'any',
		onlyAttack: false,
		chargePoolIdentifier: 'courage',
		watch: 'allies',
		reach: 4,
	},
	{
		type: 'wouldDropToZero',
		disabled: false,
		id: 'ACb1QSd5fJsWHaXt',
		identifier: '',
		label: 'Courage!',
		predicate: {
			feature: 'improved-aura',
		},
		priority: 1,
		response: 'floor',
		choice: 'automatic',
		woundInstead: '',
		moveDistance: '',
		moveDirection: 'any',
		onlyAttack: false,
		chargePoolIdentifier: 'courage',
		watch: 'allies',
		reach: 6,
	},
];

const GLORIOUS_REPRIEVE_RULES: RuleSource[] = [
	{
		type: 'wouldDropToZero',
		disabled: false,
		id: 'c3aX5UF4EMmv7s8N',
		identifier: '',
		label: 'Glorious Reprieve',
		predicate: {},
		priority: 1,
		response: 'floor',
		choice: 'automatic',
		woundInstead: '1',
		moveDistance: '',
		moveDirection: 'any',
		onlyAttack: false,
		chargePoolIdentifier: '',
		watch: 'self',
		reach: 0,
	},
	{
		type: 'wouldDropToZero',
		disabled: false,
		id: 'gK0mkM7ByKN2Rrlg',
		identifier: '',
		label: 'Glorious Reprieve',
		predicate: {},
		priority: 1,
		response: 'floor',
		choice: 'automatic',
		woundInstead: '1',
		moveDistance: '',
		moveDirection: 'any',
		onlyAttack: false,
		chargePoolIdentifier: '',
		watch: 'allies',
		reach: 4,
	},
	{
		type: 'wouldDropToZero',
		disabled: false,
		id: 'MwuucSIKwd0RGLNP',
		identifier: '',
		label: 'Glorious Reprieve',
		predicate: {
			feature: 'improved-aura',
		},
		priority: 1,
		response: 'floor',
		choice: 'automatic',
		woundInstead: '1',
		moveDistance: '',
		moveDirection: 'any',
		onlyAttack: false,
		chargePoolIdentifier: '',
		watch: 'allies',
		reach: 6,
	},
];

const SHINING_MANDATE_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'yfXRiR1BychzmQii',
		identifier: 'shining-mandate',
		label: 'Shining Mandate (1/round)',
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
				trigger: 'onTurnStart',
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
		id: 'n3hviVzKwNcPiYgv',
		identifier: '',
		label: '',
		predicate: {},
		priority: 1,
		poolIdentifier: 'shining-mandate',
		poolScope: 'item',
		cost: '1',
	},
	{
		type: 'situationalRollMode',
		disabled: false,
		id: 'Wk7ShMandIllus01',
		identifier: '',
		label: 'To see through illusions',
		predicate: {},
		priority: 1,
		value: 1,
		perStack: false,
		checkType: 'skillCheck',
		saves: [],
		abilities: [],
		skills: ['all'],
	},
];

const PARAGON_OF_POWER_RULES: RuleSource[] = [
	{
		type: 'situationalRollMode',
		disabled: false,
		id: 'DPaGLipAb56iuquH',
		identifier: '',
		label: 'To intimidate',
		predicate: {},
		priority: 1,
		value: 1,
		perStack: false,
		checkType: 'skillCheck',
		saves: [],
		abilities: [],
		skills: ['might'],
	},
];

const PARAGON_OF_VIRTUE = {
	sourceId: `${FEATURE_PREFIX}TIiGVGorAAIwq6sV`,
	name: 'paragon of virtue',
	ruleIds: new Set(['KVe65ndJ6XU7BU8u', 'J7Fuc9p4b5DK318m']),
};

/** Paragon of Power replaces Paragon of Virtue for an Oathbreaker. */
const NOT_OATHBREAKER = {
	$or: [
		{
			level: {
				max: 2,
			},
		},
		'subclass:oath-of-refuge',
		'subclass:oath-of-vengeance',
	],
};

function isEmptyPredicate(predicate: unknown): boolean {
	return (
		predicate == null ||
		(typeof predicate === 'object' && Object.keys(predicate as object).length === 0)
	);
}

/**
 * Gives existing Oathsworn copies the rules the pack now ships: Courage! and
 * Glorious Reprieve floor a drop to 0 HP for you and allies in your aura,
 * Shining Mandate is 1/round and offers advantage against illusions, and Paragon
 * of Power offers advantage to intimidate. The two Paragon of Virtue rules get the condition that stops them for an Oathbreaker, but only while
 * their condition is still the empty one the pack used to ship.
 */
class Migration108OathswornChecklist extends ChecklistMigrationBase {
	static override readonly version = 108;

	override readonly version = Migration108OathswornChecklist.version;

	override readonly title = 'Oathsworn checklist';

	protected override readonly classIdentifier = 'oathsworn';

	protected override readonly passName = 'the Oathsworn pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}vtccQkCwfuXN4gU6`,
			name: 'courage!',
			rules: COURAGE_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}FtaHvd3E92pVg1kU`,
			name: 'glorious reprieve',
			rules: GLORIOUS_REPRIEVE_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}KqEsj4GVzZOPzEgu`,
			name: 'shining mandate',
			rules: SHINING_MANDATE_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}F5gTAxtcFp7nwOuf`,
			name: 'paragon of power',
			rules: PARAGON_OF_POWER_RULES,
		},
	];

	override async updateItem(source: any): Promise<void> {
		await super.updateItem(source);
		if (source?.type !== 'feature' || !this.#isParagonOfVirtue(source)) return;

		const rules = source.system?.rules;
		if (!Array.isArray(rules)) return;
		let changed = false;
		for (const rule of rules as RuleSource[]) {
			if (!PARAGON_OF_VIRTUE.ruleIds.has(String(rule?.id))) continue;
			if (!isEmptyPredicate(rule.predicate)) continue;
			rule.predicate = foundry.utils.deepClone(NOT_OATHBREAKER);
			changed = true;
		}
		if (changed) {
			console.log(`Nimble Migration | ${source.name}: updated for ${this.passName}`);
		}
	}

	#isParagonOfVirtue(source: any): boolean {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) return sourceId === PARAGON_OF_VIRTUE.sourceId;
		const name = typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
		return name === PARAGON_OF_VIRTUE.name && source.system?.class === this.classIdentifier;
	}
}

export { Migration108OathswornChecklist };
