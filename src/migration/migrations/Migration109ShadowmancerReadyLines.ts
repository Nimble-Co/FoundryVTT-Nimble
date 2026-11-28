import {
	ChecklistMigrationBase,
	type EffectSource,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';

const SPELL_PREFIX = 'Compendium.nimble.nimble-spells.Item.';

const DEVOTED_ACOLYTE_RULES: RuleSource[] = [
	{
		type: 'situationalRollMode',
		disabled: false,
		id: 'devotedAcolyteLore',
		identifier: '',
		label: 'When the check relates to your 2 languages',
		predicate: {},
		priority: 1,
		value: 1,
		checkType: 'skillCheck',
		saves: [],
		abilities: [],
		skills: ['lore'],
	},
];

const FIENDISH_BOON_RULES: RuleSource[] = [
	{
		type: 'abilityBonus',
		disabled: false,
		id: 'fiendishBoonStat',
		identifier: '',
		label: 'Fiendish Boon (INT, or edit this rule for DEX)',
		predicate: {},
		priority: 1,
		value: '1',
		abilities: ['intelligence'],
	},
	{
		type: 'maxHitDice',
		disabled: false,
		id: 'fiendishBoonHitDice',
		identifier: '',
		label: 'Fiendish Boon',
		predicate: {},
		priority: 2,
		value: '-1',
		dieSize: 0,
	},
];

const MY_BLOOD_MY_POWER_STEPS: EffectSource[] = [
	{
		id: '9PTvomHh5YcO0ovw',
		type: 'wound',
		amount: 1,
		recipient: 'self',
		parentContext: null,
		parentNode: null,
	},
	{
		id: '3I55JyRYEuiFg0Eq',
		type: 'applyEffect',
		effectId: 'AF863MMGL3zOIaKe',
		recipient: 'self',
		tempHealingNodeId: null,
		parentContext: null,
		parentNode: null,
	},
];

/** The item effect that the Apply Effect step of My Blood, My Power gives. */
const MY_BLOOD_MY_POWER_EFFECT: Record<string, unknown> = {
	_id: 'AF863MMGL3zOIaKe',
	name: 'My Blood, My Power',
	img: 'icons/magic/death/skull-poison-green.webp',
	type: 'nimble',
	system: {
		changes: [],
		rules: [
			{
				type: 'freeSpellCost',
				disabled: false,
				id: 'uW0jTAo29BgjEhaW',
				identifier: '',
				label: 'My Blood, My Power',
				predicate: {},
				priority: 1,
				poolIdentifier: 'pilfered-power',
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
				who: 'holder',
				event: 'nextSpell',
				effectName: '',
			},
		],
		escape: {
			dc: '',
			saves: [],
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
};

const SHADOW_MINION_DIE_POOL: RuleSource = {
	type: 'chargePool',
	disabled: false,
	id: 'shadowMinionDiePool',
	identifier: 'shadow-minion-die',
	label: 'Shadow Minion Die',
	predicate: {},
	priority: 1,
	scope: 'item',
	max: '1',
	dieSize: 'd12',
	initial: 'max',
	hidden: true,
	showAsResource: false,
	hideMax: false,
	recoveries: [],
};

const SHADOW_RUSH_DAMAGE = {
	stepId: 'srMaxDamageNode1',
	from: '12',
	to: '@pools.shadow-minion-die.faces',
};

const SHADOW_MAGUS_RULES: RuleSource[] = [
	{
		type: 'modifyPool',
		disabled: false,
		id: 'shadowMagusMinionDie',
		identifier: '',
		label: 'Shadow Magus',
		predicate: {},
		priority: 1,
		poolType: 'charge',
		poolIdentifier: 'shadow-minion-die',
		dieSize: 'd10',
		maxDelta: null,
	},
];

interface SpellSpec {
	sourceId: string;
	/** Lowercased, for a copy that lost its compendium id. */
	name: string;
}

const SUMMON_SHADOW: SpellSpec = {
	sourceId: `${SPELL_PREFIX}ho2KADcmQWWTeYR0`,
	name: 'summon shadow',
};
const GREEDY_PACT_ID = `${FEATURE_PREFIX}eX8zZ1EnqDssqGuD`;

/**
 * Brings existing Shadowmancer features and spells up to what the pack now ships.
 *
 * Devoted Acolyte gains its Lore advantage, Fiendish Boon its +1 INT and its 1 fewer
 * max Hit Dice, and My Blood, My Power its Wound step and the effect that makes the next
 * tiered spell free of Pilfered Power. Shadow Rush reads the die of its minions, which
 * Shadow Magus makes a d10. Summon Shadow loses the stray cost text "Attacked", and
 * "Greedy pact" is renamed "Greedy Pact".
 *
 * Rules and the effect are added by id, steps only to an empty card, and a value changes
 * only while it is still the old pack value. A second run changes nothing.
 */
class Migration109ShadowmancerReadyLines extends ChecklistMigrationBase {
	static override readonly version = 109;

	override readonly version = Migration109ShadowmancerReadyLines.version;

	override readonly title = 'Shadowmancer features and spells';

	protected override readonly classIdentifier = 'shadowmancer';

	protected override readonly passName = 'the Shadowmancer pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}D7CnHQbZbvI4yDTK`,
			name: 'devoted acolyte',
			rules: DEVOTED_ACOLYTE_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}YkmdeKqEaGwhcKz1`,
			name: 'fiendish boon',
			rules: FIENDISH_BOON_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}yN17BG160gzOvw5f`,
			name: 'my blood, my power',
			effects: MY_BLOOD_MY_POWER_STEPS,
		},
		{
			sourceId: `${FEATURE_PREFIX}3jOQK87BBM5woiYT`,
			name: 'shadow rush',
			rules: [SHADOW_MINION_DIE_POOL],
		},
		{
			sourceId: `${FEATURE_PREFIX}rsweKrsF43vLf3nt`,
			name: 'shadow magus',
			rules: SHADOW_MAGUS_RULES,
		},
	];

	override async updateItem(source: any): Promise<void> {
		if (source?.type === 'spell') {
			this.#updateSpell(source);
			return;
		}
		await super.updateItem(source);
		if (source?.type !== 'feature' || !source.system) return;
		this.#addMyBloodMyPowerEffect(source);
		this.#readMinionDie(source);
		this.#renameGreedyPact(source);
	}

	#updateSpell(source: any): void {
		if (!source.system) return;
		if (this.#isSpell(source, SUMMON_SHADOW)) this.#clearSummonShadowCostText(source);
	}

	#isSpell(source: any, spec: SpellSpec): boolean {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) return sourceId === spec.sourceId;
		const name = typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
		const classes = source.system?.classes;
		return name === spec.name && Array.isArray(classes) && classes.includes('shadowmancer');
	}

	#clearSummonShadowCostText(source: any): void {
		const cost = source.system.activation?.cost;
		if (cost?.details !== 'Attacked') return;
		cost.details = '';
		console.log(`Nimble Migration | ${source.name}: updated for the Shadowmancer pass`);
	}

	/** Only while the card has the shipped Apply Effect step, which needs this effect. */
	#addMyBloodMyPowerEffect(source: any): void {
		const steps = source.system.activation?.effects;
		const effectId = MY_BLOOD_MY_POWER_EFFECT._id;
		const applies =
			Array.isArray(steps) &&
			steps.some(
				(step: EffectSource) => step?.type === 'applyEffect' && step.effectId === effectId,
			);
		if (!applies) return;
		const effects: Record<string, unknown>[] = Array.isArray(source.effects) ? source.effects : [];
		if (effects.some((effect) => effect?._id === effectId)) return;
		source.effects = [...effects, foundry.utils.deepClone(MY_BLOOD_MY_POWER_EFFECT)];
	}

	/** Only on a copy with the pool the formula reads: without it, the damage would be 0. */
	#readMinionDie(source: any): void {
		const { rules, activation } = source.system;
		if (!Array.isArray(rules) || !Array.isArray(activation?.effects)) return;
		if (!rules.some((rule: RuleSource) => rule?.id === SHADOW_MINION_DIE_POOL.id)) return;
		const step = activation.effects.find(
			(node: EffectSource) => node?.id === SHADOW_RUSH_DAMAGE.stepId,
		);
		if (step?.formula === SHADOW_RUSH_DAMAGE.from) step.formula = SHADOW_RUSH_DAMAGE.to;
	}

	#renameGreedyPact(source: any): void {
		if (source.name !== 'Greedy pact') return;
		const sourceId = toPackSourceId(this.getSourceId(source));
		const matches = isCompendiumId(sourceId)
			? sourceId === GREEDY_PACT_ID
			: source.system?.class === 'shadowmancer';
		if (!matches) return;
		source.name = 'Greedy Pact';
		console.log('Nimble Migration | Greedy pact: renamed Greedy Pact');
	}
}

export { Migration109ShadowmancerReadyLines };
