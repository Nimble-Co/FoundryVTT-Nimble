import {
	ChecklistMigrationBase,
	type EffectSource,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';

const AMBUSHER_ID = 'T5aazQ8brC6Rj4Qh';

const AMBUSHER_RULES: RuleSource[] = [
	{
		type: 'applyCondition',
		disabled: false,
		id: 'ambusher-advantage',
		identifier: '',
		label: 'Ambusher',
		predicate: {},
		priority: 1,
		condition: '',
		trigger: 'onInitiative',
		effectId: 'AGBDVbA2e1TKU5Bx',
		wounds: 0,
		attackSource: 'any',
		attackOrigin: '',
		originAttacker: 'self',
		manaAtLeast: 0,
	},
	{
		type: 'applyCondition',
		disabled: false,
		id: 'ambusher-free-mark',
		identifier: '',
		label: 'Ambusher',
		predicate: {},
		priority: 1,
		condition: '',
		trigger: 'onInitiative',
		effectId: 'pEuyHDGATRvqMa1F',
		wounds: 0,
		attackSource: 'any',
		attackOrigin: '',
		originAttacker: 'self',
		manaAtLeast: 0,
	},
];

/** The item effects the Ambusher rules put on the Hunter, by `_id`. */
const AMBUSHER_ITEM_EFFECTS: Record<string, unknown>[] = [
	{
		_id: 'AGBDVbA2e1TKU5Bx',
		name: 'Ambusher',
		img: 'icons/magic/nature/stealth-hide-beast-eyes-green.webp',
		type: 'nimble',
		system: {
			changes: [],
			rules: [
				{
					type: 'heldRoll',
					disabled: false,
					id: 'Oe4K2loj2V228yWK',
					identifier: '',
					label: 'Ambusher',
					predicate: {},
					priority: 1,
					heldKind: 'advantage',
					value: 1,
					whichRoll: 'holderAttacks',
					usedUp: true,
					meleeOnly: false,
					fromSourceOnly: false,
					damageType: '',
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
		},
		description: '',
		disabled: false,
		origin: null,
		transfer: false,
		statuses: [],
		flags: {},
		folder: null,
	},
	{
		_id: 'pEuyHDGATRvqMa1F',
		name: "Ambusher (Hunter's Mark)",
		img: 'icons/magic/nature/stealth-hide-beast-eyes-green.webp',
		type: 'nimble',
		system: {
			changes: [],
			rules: [
				{
					type: 'actionCost',
					disabled: false,
					id: '7E4MiFb4IFrgOuhG',
					identifier: '',
					label: 'Ambusher',
					predicate: {},
					priority: 1,
					applies: 'item',
					mode: 'set',
					value: '0',
					itemTypes: [],
					itemIdentifier: 'hunters-mark',
					tieredOnly: false,
					reactions: [],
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
					event: 'applyEffect',
					effectName: 'marked',
				},
				{
					kind: 'turn',
					boundary: 'end',
					clock: 'holder',
					span: 'nextTurn',
					value: null,
					units: null,
					who: null,
					event: null,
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

const HERBALIST_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'resourceful-herbalist-salves',
		identifier: 'healing-salves',
		label: 'Healing Salves',
		predicate: {},
		priority: 1,
		scope: 'actor',
		max: '@will',
		dieSize: null,
		initial: 'zero',
		hidden: false,
		showAsResource: true,
		recoveries: [
			{
				trigger: 'safeRest',
				mode: 'set',
				value: '0',
				temporary: false,
				notWhenSpent: false,
				needsFeatureEffects: false,
				predicate: {},
			},
		],
	},
];

const HERBALIST_STEPS: EffectSource[] = [
	{
		id: '9ISOe6PZFCGiTnvv',
		type: 'pool',
		poolType: 'charge',
		action: 'fillCount',
		poolIdentifier: 'actor:healing-salves',
		value: 99,
		predicate: {},
		parentContext: null,
		parentNode: null,
	},
];

const HEALING_SALVE_RULES: RuleSource[] = [
	{
		type: 'chargeConsumer',
		disabled: false,
		id: 'healing-salve-spend',
		identifier: '',
		label: '',
		predicate: {},
		priority: 1,
		poolIdentifier: 'healing-salves',
		poolScope: 'actor',
		cost: '1',
	},
];

const SURVIVALIST_RULES: RuleSource[] = [
	{
		type: 'armorClass',
		disabled: false,
		id: 'unparalleled-survivalist-armor',
		identifier: '',
		label: 'Unparalleled Survivalist',
		predicate: {},
		priority: 1,
		formula: '@will',
		mode: 'add',
	},
];

/**
 * Brings existing Hunter features up to what the pack now ships (the Hunter ready lines).
 *
 * Ambusher gets its two Initiative rules and the two effects they apply, Resourceful
 * Herbalist its Healing Salves pool and craft step, Healing Salve its spend of one salve,
 * and Unparalleled Survivalist its +WIL armor. Steps and effects are added by id. A rule
 * is added unless the item has it, or has its own rule for the same pool. A GM's own edits
 * stay, and a second run changes nothing.
 */
class Migration106HunterReadyLines extends ChecklistMigrationBase {
	static override readonly version = 106;

	override readonly version = Migration106HunterReadyLines.version;

	override readonly title = 'Hunter ready lines';

	protected override readonly classIdentifier = 'hunter';

	protected override readonly passName = 'the Hunter ready lines';

	protected override readonly features: FeatureSpec[] = [
		{ sourceId: `${FEATURE_PREFIX}${AMBUSHER_ID}`, name: 'ambusher', rules: AMBUSHER_RULES },
		{
			sourceId: `${FEATURE_PREFIX}Lxux8S00JUohaw87`,
			name: 'resourceful herbalist',
			rules: HERBALIST_RULES,
			steps: HERBALIST_STEPS,
		},
		{
			sourceId: `${FEATURE_PREFIX}RLfAF3ftarBZBFF2`,
			name: 'healing salve',
			rules: HEALING_SALVE_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}2bB8Ro9sb86nuvJb`,
			name: 'unparalleled survivalist',
			rules: SURVIVALIST_RULES,
		},
	];

	override async updateItem(source: any): Promise<void> {
		await super.updateItem(source);
		if (source?.type !== 'feature' || !this.#isAmbusher(source)) return;

		if (source.effects == null) source.effects = [];
		if (!Array.isArray(source.effects)) return;
		const ids = new Set(source.effects.map((effect: { _id?: unknown }) => effect?._id));
		const missing = AMBUSHER_ITEM_EFFECTS.filter((effect) => !ids.has(effect._id));
		if (missing.length < 1) return;

		source.effects.push(...missing.map((effect) => foundry.utils.deepClone(effect)));
		console.log(`Nimble Migration | ${source.name}: Ambusher effects added`);
	}

	#isAmbusher(source: any): boolean {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) return sourceId === `${FEATURE_PREFIX}${AMBUSHER_ID}`;
		const name = typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
		return name === 'ambusher' && source.system?.class === this.classIdentifier;
	}
}

export { Migration106HunterReadyLines };
