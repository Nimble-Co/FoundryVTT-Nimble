import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';

const BACKGROUND = 'Compendium.nimble.nimble-backgrounds.Item.';

/**
 * Brings existing copies of Ear to the Ground, History Buff, Taste for the Finer Things and
 * Tradesman/Artisan up to the pack: each offers its advantage on skill checks as a tick in the
 * check roll dialog.
 */
class Migration116BackgroundSituationalAdvantage extends CopyRefreshMigrationBase {
	static override readonly version = 116;

	override readonly version = Migration116BackgroundSituationalAdvantage.version;

	override readonly title = 'Background Situational Advantage';

	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: `${BACKGROUND}Y67H9tl5yXszpuyr`,
			name: 'Ear to the Ground',
			type: 'background',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${BACKGROUND}N39t0wQbYX5whLhq`,
			name: 'History Buff',
			type: 'background',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${BACKGROUND}jOJsROIEAeLnUHtN`,
			name: 'Taste for the Finer Things',
			type: 'background',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${BACKGROUND}UwYBc0O8bLqgYTJq`,
			name: 'Tradesman/Artisan',
			type: 'background',
			old: { 'system.rules': [] },
		},
	];
}

export { Migration116BackgroundSituationalAdvantage };
