import {
	ChecklistMigrationBase,
	type EffectSource,
	FEATURE_PREFIX,
	type FeatureSpec,
	type RuleSource,
} from '../ChecklistMigrationBase.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';

const CHORD_OF_CHAOS_ID = `${FEATURE_PREFIX}Cfd30fmFL4O96kWt`;

/** Lowercased, for a copy that lost its compendium id. */
const CHORD_OF_CHAOS_NAME = 'chord of chaos';

const SONG_OF_DOMINATION_ID = `${FEATURE_PREFIX}5mrzrxva3pgBMguc`;

const SONG_OF_DOMINATION_NAME = 'song of domination';

const SONG_OF_DOMINATION_STEP_ID = 'DKHIJBHBwAcuejk6';

const CHORD_OF_CHAOS_RULES: RuleSource[] = [
	{
		type: 'chargePool',
		disabled: false,
		id: 'chord-of-chaos-use-pool',
		identifier: 'chord-of-chaos-use',
		label: 'Chord of Chaos use',
		predicate: {},
		priority: 1,
		scope: 'item',
		max: '1',
		dieSize: null,
		initial: 'max',
		recoveries: [{ trigger: 'encounterEnd', mode: 'refresh', value: '1' }],
	},
	{
		type: 'chargeConsumer',
		disabled: false,
		id: 'chord-of-chaos-use-consumer',
		identifier: '',
		label: '',
		predicate: {},
		priority: 2,
		poolIdentifier: 'chord-of-chaos-use',
		poolScope: 'item',
		cost: '1',
	},
];

const CHORD_OF_CHAOS_EFFECTS: EffectSource[] = [
	{
		id: 'ckDU46oa6iwV0tRL',
		type: 'move',
		kind: 'forced',
		recipient: 'targets',
		distance: '3',
		distanceBySize: {},
		ignoreDifficultTerrain: true,
		upTo: true,
		direction: 'any',
		parentContext: null,
		parentNode: null,
	},
];

/**
 * Brings existing Songweaver features up to what the pack now ships (the
 * Songweaver checklist pass).
 *
 * Chord of Chaos gains its once an encounter use, the forced move of up to 3
 * spaces it gives each target, and the action it costs. Song of Domination
 * puts its effect on only the creatures that fail the save.
 */
class Migration104SongweaverChecklist extends ChecklistMigrationBase {
	static override readonly version = 104;

	override readonly version = Migration104SongweaverChecklist.version;

	override readonly title = 'Songweaver checklist features';

	protected override readonly classIdentifier = 'songweaver';

	protected override readonly passName = 'the Songweaver pass';

	protected override readonly features: FeatureSpec[] = [
		{
			sourceId: CHORD_OF_CHAOS_ID,
			name: CHORD_OF_CHAOS_NAME,
			rules: CHORD_OF_CHAOS_RULES,
			effects: CHORD_OF_CHAOS_EFFECTS,
		},
	];

	override async updateItem(source: any): Promise<void> {
		await super.updateItem(source);
		if (source?.type !== 'feature') return;

		if (this.#is(source, CHORD_OF_CHAOS_ID, CHORD_OF_CHAOS_NAME)) this.#setCost(source);
		if (this.#is(source, SONG_OF_DOMINATION_ID, SONG_OF_DOMINATION_NAME)) {
			this.#setRecipient(source);
		}
	}

	#setCost(source: any): void {
		const cost = source.system?.activation?.cost;
		if (cost?.type === 'none' && cost?.quantity === 1 && cost?.isReaction === false) {
			cost.type = 'action';
			console.log('Nimble Migration | Chord of Chaos: now costs an action');
		}
	}

	#setRecipient(source: any): void {
		const steps = source.system?.activation?.effects;
		if (!Array.isArray(steps)) return;
		const step = steps
			.flatMap((save) => save?.on?.failedSave ?? [])
			.find((node) => node?.id === SONG_OF_DOMINATION_STEP_ID);
		if (step?.recipient !== 'targets') return;

		step.recipient = 'savers';
		console.log('Nimble Migration | Song of Domination: only on creatures that fail the save');
	}

	#is(source: any, id: string, itemName: string): boolean {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) return sourceId === id;
		const name = typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
		return name === itemName && source.system?.class === this.classIdentifier;
	}
}

export { Migration104SongweaverChecklist };
