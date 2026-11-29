import {
	ChecklistMigrationBase,
	type EffectSource,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';

const IDS = {
	piercing: 'FpAasHdqW9jG2C8V',
	commandingPresence: 'cmrCy26QPZrZ0eFN',
	reposition: 'hWrYsftBYW68IXzv',
	flashstep: 'PHKMZxbcbhd2aExR',
	advance: 'fht1hR5rcOu25b9a',
} as const;

const COMMANDING_PRESENCE_IMG = 'icons/magic/sonic/scream-wail-shout-teal.webp';

const SAVE_ID = 'MurW2xoElJHuETl3';
const COMMAND_EFFECT_ID = 'G7ZNsrBjyVQJYPFF';
const IMMUNITY_EFFECT_ID = 'mWA734b54U7zvf1F';

const NO_MOMENT_FIELDS = { value: null, units: null, who: null, event: null, effectName: '' };

const piercingRule: RuleSource = {
	type: 'attackOutcome',
	disabled: false,
	id: 'c5YgX00Ix8JVIt31',
	attackSource: 'weapon',
	identifier: '',
	label: 'Piercing',
	predicate: { $and: ['attack:damageType:piercing'] },
	priority: 1,
	side: 'yourAttacks',
	cannotMiss: false,
	critRange: 0,
	forceCrit: 'none',
	ignoreArmor: true,
	anyDieCrits: false,
	attackDelivery: 'any',
	thisItemOnly: false,
	otherCreature: { $and: ['target:armor:medium'] },
	chargePoolIdentifier: '',
};

const [advancePool, advanceConsumer, advanceTrigger] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 's3Sa9A4b3tewdtd7',
		identifier: 'advance',
		label: 'Advance! (1/round)',
		predicate: {},
		priority: 1,
		scope: 'item',
		max: '1',
		dieSize: null,
		initial: 'max',
		hidden: false,
		showAsResource: false,
		recoveries: [{ trigger: 'onTurnStart', mode: 'refresh', value: '1' }],
	},
	{
		type: 'chargeConsumer',
		disabled: false,
		id: 'hs3yDREO8A5GYvfH',
		identifier: '',
		label: '',
		predicate: {},
		priority: 2,
		poolIdentifier: 'advance',
		poolScope: 'item',
		cost: '1',
	},
	{
		type: 'movementTrigger',
		disabled: false,
		id: 'cBz3Krf6GTz26khb',
		identifier: '',
		label: 'Advance!',
		predicate: {},
		priority: 3,
		event: 'selfMoved',
		creature: 'enemy',
		kinds: ['regular', 'free'],
		minSpaces: 0,
		spacesScope: 'thisMovement',
		geometry: 'movedToward',
		reachSource: 'fixed',
		reach: 1,
		minTargets: 1,
		observerScope: 'self',
		allyRadius: 6,
		message: '',
		whisper: true,
	},
] as RuleSource[];

/**
 * The Advance! rules, in groups a GM's own rule of the named type stands in for:
 * any charge pool is the 1/round limit, any Movement Trigger is the offer.
 */
const ADVANCE_RULE_GROUPS: Array<{ coveredBy: string; rules: RuleSource[] }> = [
	{ coveredBy: 'chargePool', rules: [advancePool, advanceConsumer] },
	{ coveredBy: 'movementTrigger', rules: [advanceTrigger] },
];

function allyMove(id: string): EffectSource {
	return {
		id,
		type: 'move',
		kind: 'free',
		recipient: 'targets',
		distance: '@speed',
		distanceBySize: {},
		ignoreDifficultTerrain: false,
		direction: 'any',
		parentContext: null,
		parentNode: null,
	};
}

function applyOnFailedSave(id: string, effectId: string): EffectSource {
	return {
		id,
		type: 'applyEffect',
		effectId,
		recipient: 'savers',
		tempHealingNodeId: null,
		parentContext: 'failedSave',
		parentNode: SAVE_ID,
	};
}

const commandingPresenceSave: EffectSource = {
	id: SAVE_ID,
	type: 'savingThrow',
	savingThrowType: 'will',
	saveDC: '10+@strength',
	sharedRolls: [],
	on: {
		failedSave: [
			applyOnFailedSave('SPpade7LChqhydNK', COMMAND_EFFECT_ID),
			applyOnFailedSave('voNXncmd1xFVHH32', IMMUNITY_EFFECT_ID),
		],
		passedSave: [],
	},
	parentContext: null,
	parentNode: null,
};

function timedEffect(_id: string, name: string, description: string, lastsUntil: object) {
	return {
		_id,
		name,
		img: COMMANDING_PRESENCE_IMG,
		type: 'nimble',
		system: {
			changes: [],
			rules: [],
			lastsUntil: [lastsUntil],
			escape: { dc: '', saves: ['strength', 'dexterity'] },
			tempHp: null,
			minor: false,
		},
		description,
		disabled: false,
		origin: null,
		transfer: false,
		statuses: [],
		flags: {},
		folder: null,
	};
}

const commandingPresenceEffects = [
	timedEffect(
		COMMAND_EFFECT_ID,
		'Commanding Presence',
		'Must spend its entire next turn obeying the command, provided it is not obviously harmful to itself.',
		{ kind: 'turn', boundary: 'end', clock: 'holder', span: 'nextTurn', ...NO_MOMENT_FIELDS },
	),
	timedEffect(
		IMMUNITY_EFFECT_ID,
		'Immune to Commanding Presence',
		'Immune to Commanding Presence for 1 day.',
		{
			kind: 'time',
			boundary: null,
			clock: null,
			span: null,
			...NO_MOMENT_FIELDS,
			value: 1,
			units: 'days',
		},
	),
];

interface StepSpec {
	itemId: string;
	/** Added at the root unless a root step of the same type is there. */
	step: EffectSource;
	/** Item effects the step applies, added by id. */
	itemEffects?: Array<{ _id: string }>;
}

const STEPS: StepSpec[] = [
	{
		itemId: IDS.commandingPresence,
		step: commandingPresenceSave,
		itemEffects: commandingPresenceEffects,
	},
	{ itemId: IDS.reposition, step: allyMove('DFzhdinYBuqCadqn') },
	{ itemId: IDS.flashstep, step: allyMove('kuTbvNze9Rqzz7xJ') },
];

const OLD_FLASHSTEP_COST = { details: '', quantity: 1, type: 'action', isReaction: false };

const FEATURES: FeatureSpec[] = [
	{ sourceId: `${FEATURE_PREFIX}${IDS.piercing}`, name: 'piercing', rules: [piercingRule] },
	{ sourceId: `${FEATURE_PREFIX}${IDS.commandingPresence}`, name: 'commanding presence' },
	{ sourceId: `${FEATURE_PREFIX}${IDS.reposition}`, name: 'reposition!' },
	{ sourceId: `${FEATURE_PREFIX}${IDS.flashstep}`, name: 'flashstep' },
	{ sourceId: `${FEATURE_PREFIX}${IDS.advance}`, name: 'advance!' },
];

/**
 * Brings existing copies of five Commander features up to the pack: Piercing
 * ignores Medium Armor, Commanding Presence rolls its WIL save and applies the
 * command and its immunity, Reposition! and Flashstep let 1 ally move for free,
 * Flashstep is also a reaction, and Advance! is 1/round and offered after you
 * move toward an enemy.
 *
 * Rules are added by id. The Advance! pool and consumer are not added when the
 * item has a charge pool of its own, and its trigger not when the item has a
 * Movement Trigger of its own. Steps are added unless the item already has a
 * root step of the same type, and item effects by id. The Flashstep cost changes only while it
 * is still the old pack value. A second run changes nothing.
 */
class Migration105CommanderReadyLines extends ChecklistMigrationBase {
	static override readonly version = 105;

	override readonly version = Migration105CommanderReadyLines.version;

	override readonly title = 'Commander ready lines';

	protected override readonly classIdentifier = 'commander';

	protected override readonly passName = 'the Commander ready lines';

	protected override readonly features = FEATURES;

	override async updateItem(source: any): Promise<void> {
		await super.updateItem(source);
		if (source?.type !== 'feature' || !source.system) return;

		const itemId = this.#packItemId(source);
		if (!itemId) return;

		const changed = [
			this.#addStep(source, itemId),
			itemId === IDS.advance && this.#addAdvanceRules(source),
			itemId === IDS.flashstep && this.#setFlashstepCost(source),
		].some(Boolean);
		if (!changed) return;

		console.log(`Nimble Migration | ${source.name}: updated for the Commander ready lines`);
	}

	/** The pack id of the feature, from its compendium id or its class and name. */
	#packItemId(source: any): string | undefined {
		const sourceId = toPackSourceId(this.getSourceId(source));
		const feature = isCompendiumId(sourceId)
			? FEATURES.find((spec) => spec.sourceId === sourceId)
			: FEATURES.find(
					(spec) =>
						spec.name ===
							String(source.name ?? '')
								.trim()
								.toLowerCase() && source.system?.class === this.classIdentifier,
				);
		return feature?.sourceId.slice(FEATURE_PREFIX.length);
	}

	#addAdvanceRules(source: any): boolean {
		const system = source.system;
		if (system.rules == null) system.rules = [];
		if (!Array.isArray(system.rules)) return false;
		const existing: RuleSource[] = system.rules;

		let changed = false;
		for (const group of ADVANCE_RULE_GROUPS) {
			const ids = new Set(group.rules.map((rule) => rule.id));
			const ownRule = existing.some((rule) => rule?.type === group.coveredBy && !ids.has(rule.id));
			if (ownRule) continue;
			for (const wanted of group.rules) {
				if (existing.some((rule) => rule?.id === wanted.id)) continue;
				existing.push(foundry.utils.deepClone(wanted));
				changed = true;
			}
		}
		return changed;
	}

	#addStep(source: any, itemId: string): boolean {
		const spec = STEPS.find((each) => each.itemId === itemId);
		if (!spec) return false;

		const activation = source.system.activation;
		if (!activation || typeof activation !== 'object') return false;
		if (activation.effects == null) activation.effects = [];
		if (!Array.isArray(activation.effects)) return false;
		const steps: EffectSource[] = activation.effects;
		const covered = steps.some(
			(step) =>
				step?.id === spec.step.id || (step?.type === spec.step.type && step?.parentNode == null),
		);
		if (covered) return false;

		steps.push(foundry.utils.deepClone(spec.step));
		if (spec.itemEffects) {
			if (!Array.isArray(source.effects)) source.effects = [];
			for (const effect of spec.itemEffects) {
				if (source.effects.some((each: { _id?: string }) => each?._id === effect._id)) continue;
				source.effects.push(foundry.utils.deepClone(effect));
			}
		}
		return true;
	}

	#setFlashstepCost(source: any): boolean {
		const cost = source.system.activation?.cost;
		if (!cost || typeof cost !== 'object') return false;
		const isOld = Object.entries(OLD_FLASHSTEP_COST).every(([key, value]) => cost[key] === value);
		if (!isOld) return false;

		cost.details = "on an ally's turn";
		cost.isReaction = true;
		return true;
	}
}

export { Migration105CommanderReadyLines };
