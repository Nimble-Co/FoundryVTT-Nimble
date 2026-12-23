import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';

const FEATURE = 'Compendium.nimble.nimble-class-features.Item.';

/** Gives existing copies of the five features that spend Hit Dice their new rules and steps. */
class Migration119HitDiceFeatures extends CopyRefreshMigrationBase {
	static override readonly version = 119;

	override readonly version = Migration119HitDiceFeatures.version;

	override readonly title = 'Features that spend Hit Dice';

	// Generated from `git diff b76231736 -- packs`: each changed pack document and its old values.
	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: `${FEATURE}5rvEvFTcLsZnp6Uq`,
			name: 'Infuse Strength',
			type: 'feature',
			classIdentifier: 'zephyr',
			old: { 'system.rules': [], 'system.activation.effects': [] },
		},
		{
			snapshotId: `${FEATURE}sYJ4IREnwdrhzp8E`,
			name: 'I Can Do This ALL DAY!',
			type: 'feature',
			classIdentifier: 'commander',
			old: {
				'system.rules': [
					{
						type: 'chargePool',
						disabled: false,
						id: 'i-can-do-this-all-day-use-pool',
						identifier: 'i-can-do-this-all-day-use',
						label: 'I Can Do This ALL DAY! use',
						predicate: {},
						priority: 1,
						scope: 'item',
						max: '1',
						dieSize: null,
						initial: 'max',
						recoveries: [{ trigger: 'encounterStart', mode: 'refresh', value: '1' }],
					},
					{
						type: 'chargeConsumer',
						disabled: false,
						id: 'i-can-do-this-all-day-use-consumer',
						identifier: '',
						label: '',
						predicate: {},
						priority: 2,
						poolIdentifier: 'i-can-do-this-all-day-use',
						poolScope: 'item',
						cost: '1',
					},
				],
				'system.activation.effects': [
					{
						id: 'O0SxGYEXguqDORKt',
						type: 'note',
						noteType: 'reminder',
						text: 'set HP = sum rolled Hit dice',
						parentContext: null,
						parentNode: null,
					},
				],
			},
		},
		{
			snapshotId: `${FEATURE}k4Do4QKCYg68ThuR`,
			name: 'Rising Phoenix',
			type: 'feature',
			classIdentifier: 'commander',
			old: { 'system.rules': [], 'system.activation.effects': [], effects: [] },
		},
		{
			snapshotId: `${FEATURE}Sg4biAyJcsTtWGEr`,
			name: 'Song of Rest',
			type: 'feature',
			classIdentifier: 'songweaver',
			old: { 'system.rules': [], 'system.activation.effects': [], effects: [] },
		},
		{
			snapshotId: `${FEATURE}VI69M0QiJh5TOw5R`,
			name: 'Mountainous Tenacity',
			type: 'feature',
			classIdentifier: 'berserker',
			old: { 'system.rules': [] },
		},
	];
}

export { Migration119HitDiceFeatures };
