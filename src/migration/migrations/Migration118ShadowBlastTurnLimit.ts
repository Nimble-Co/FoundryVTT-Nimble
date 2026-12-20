import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';

/** Gives existing Shadow Blast copies their 1/turn limit. */
class Migration118ShadowBlastTurnLimit extends CopyRefreshMigrationBase {
	static override readonly version = 118;

	override readonly version = Migration118ShadowBlastTurnLimit.version;

	override readonly title = 'Shadow Blast is 1/turn';

	protected override readonly rows: CopyRefreshRow[] = [
		{
			snapshotId: 'Compendium.nimble.nimble-spells.Item.9TNPdOXlCcGgxw6r',
			name: 'Shadow Blast',
			type: 'spell',
			old: { 'system.rules': [] },
		},
	];
}

export { Migration118ShadowBlastTurnLimit };
