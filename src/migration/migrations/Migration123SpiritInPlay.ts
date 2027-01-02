import { CopyRefreshMigrationBase } from '../CopyRefreshMigrationBase.js';
import type { CopyRefreshRow } from '../compendiumCopyRefresh.js';

const FEATURE = 'Compendium.nimble.nimble-class-features.Item.';

const OLD_DESCRIPTION =
	'<p>Action: Summon a spirit companion that follows you and is immune to harm. It lasts until you cast this spell again, take a Safe Rest, or it heals a number of times equal to the mana spent summoning it.</p><p>Action: It attacks or heals a creature within Reach 4. It attacks for 1d6+WIL radiant damage (ignoring armor), or heals for the same amount.</p><p><strong>Upcasting:</strong> Increment its die size by 1 (max d12), +1 healing use.</p>';

/**
 * Brings existing copies up to what the pack now ships: the Lifebinding Spirit action waits
 * on the spirit itself being in play, and its text leads with what the spirit does.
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
			old: {
				'system.rules': [],
				'system.description': OLD_DESCRIPTION,
			},
		},
	];
}

export { Migration123SpiritInPlay };
