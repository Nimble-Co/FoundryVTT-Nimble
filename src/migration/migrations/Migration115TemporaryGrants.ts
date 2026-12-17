import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';

const FEATURE = 'Compendium.nimble.nimble-class-features.Item.';

/**
 * Brings existing copies up to what the pack now ships: Enduring Soul gives
 * Temporary Hit Dice when you roll Initiative, and Empowered Conduit regains a
 * temporary use of Searing Light.
 */
class Migration115TemporaryGrants extends CopyRefreshMigrationBase {
	static override readonly version = 115;

	override readonly version = Migration115TemporaryGrants.version;

	override readonly title = 'Temporary Grants';

	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: `${FEATURE}QMLGOq2QjylZDCrK`,
			name: 'Enduring Soul',
			type: 'feature',
			classIdentifier: 'zephyr',
			old: { 'system.rules': [] },
		},
		{
			snapshotId: `${FEATURE}jE4ehCQp1pkASqaa`,
			name: 'Empowered Conduit',
			type: 'feature',
			classIdentifier: 'shepherd',
			old: { 'system.rules': [] },
		},
	];
}

export { Migration115TemporaryGrants };
