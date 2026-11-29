import {
	ChecklistMigrationBase,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';

const SEARING_LIGHT_SOURCE_ID = `${FEATURE_PREFIX}KQiBYDr1BBTE0iJq`;
const SEARING_LIGHT_IDENTIFIER = 'searing-light';
const SEARING_LIGHT_REACH = { attackType: 'reach', distance: 6 };

const LIGHT_BEARER_RULES: RuleSource[] = [
	{
		type: 'modifyPool',
		disabled: false,
		id: 'light-bearer-initiative-regain',
		identifier: '',
		label: 'Light Bearer: regain 1 use of Searing Light when you roll Initiative',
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

const VEILWALKERS_BLESSING_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'veilwalkers-blessing-uses',
		identifier: 'veilwalkers-blessing',
		label: "Veilwalker's Blessing (1/Safe Rest)",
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
];

const CONDUIT_OF_DEATH_RULES: RuleSource[] = [
	{
		type: 'modifyPool',
		disabled: false,
		id: 'conduit-of-death-initiative-regain',
		identifier: '',
		label: "Conduit of Death: Veilwalker's Blessing recharges when you roll Initiative",
		predicate: {},
		priority: 1,
		poolType: 'charge',
		poolIdentifier: 'veilwalkers-blessing',
		dieSize: null,
		maxDelta: null,
		addRefills: [
			{ trigger: 'onInitiativeRolled', mode: 'add', value: '1', temporary: true, predicate: {} },
		],
	},
];

/**
 * Brings existing Shepherd features up to what the pack now ships.
 *
 * Light Bearer and Conduit of Death gain their temporary refill when you roll
 * Initiative, Veilwalker's Blessing its 1/Safe Rest pool, and Searing Light its
 * identifier and Reach 6, each set only while the item still has the old pack value.
 */
class Migration111ShepherdInitiativeRefills extends ChecklistMigrationBase {
	static override readonly version = 111;

	override readonly version = Migration111ShepherdInitiativeRefills.version;

	override readonly title = 'Shepherd features';

	protected override readonly classIdentifier = 'shepherd';

	protected override readonly passName = 'the Shepherd pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: `${FEATURE_PREFIX}veDJxoUwUkaRqok1`,
			name: 'light bearer',
			rules: LIGHT_BEARER_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}s1ARlmORiF01zeEr`,
			name: "veilwalker's blessing",
			rules: VEILWALKERS_BLESSING_RULES,
		},
		{
			sourceId: `${FEATURE_PREFIX}dLeMMQxmM2JB0mSD`,
			name: 'conduit of death',
			rules: CONDUIT_OF_DEATH_RULES,
		},
	];

	override async updateItem(source: any): Promise<void> {
		await super.updateItem(source);
		if (source?.type !== 'feature' || !source.system) return;
		if (!this.#isSearingLight(source)) return;

		const changed = [this.#setIdentifier(source.system), this.#setReach(source.system)];
		if (!changed.some(Boolean)) return;
		console.log(`Nimble Migration | ${source.name}: updated for ${this.passName}`);
	}

	#setIdentifier(system: any): boolean {
		if (system.identifier !== '') return false;
		system.identifier = SEARING_LIGHT_IDENTIFIER;
		return true;
	}

	/** The pack shipped no attack type and no distance, which a world stores as '' and 1. */
	#setReach(system: any): boolean {
		const targets = system.activation?.targets;
		if (!targets || targets.attackType || (targets.distance ?? 1) !== 1) return false;
		Object.assign(targets, SEARING_LIGHT_REACH);
		return true;
	}

	#isSearingLight(source: any): boolean {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) return sourceId === SEARING_LIGHT_SOURCE_ID;
		const name = typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
		return name === 'searing light' && source.system.class === this.classIdentifier;
	}
}

export { Migration111ShepherdInitiativeRefills };
