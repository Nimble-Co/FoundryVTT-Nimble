import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';

const FEATURE = 'Compendium.nimble.nimble-class-features.Item.';

/**
 * Brings existing copies up to what the pack now ships: the Lifebinding Spirit action waits
 * on the spirit itself being in play.
 */
class Migration123SpiritInPlay extends CopyRefreshMigrationBase {
	static override readonly version = 123;

	override readonly version = Migration123SpiritInPlay.version;

	override readonly title = 'Spirit In Play';

	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: `${FEATURE}n6Df3QpL8sV1xR2M`,
			name: 'Lifebinding Spirit',
			type: 'feature',
			classIdentifier: 'shepherd',
			old: { 'system.rules': [] },
		},
	];
}

export { Migration123SpiritInPlay };
