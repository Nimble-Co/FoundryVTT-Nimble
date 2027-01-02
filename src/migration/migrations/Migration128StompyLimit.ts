import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';
import { MigrationBase, type MigrationKind } from '../MigrationBase.js';

export class Migration128StompyLimit extends MigrationBase {
	static override readonly version = 128;
	override readonly version = Migration128StompyLimit.version;
	override readonly title = 'Stompy summon limit';
	override readonly kind: MigrationKind = 'content';

	override async updateItem(source: any): Promise<void> {
		if (source.type !== 'feature' || !Array.isArray(source.system?.rules)) return;
		const id = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(id)) {
			if (id !== 'Compendium.nimble.nimble-class-features.Item.sTNB6EgF2FC5KyQZ') return;
		} else if (source.system.class !== 'songweaver') return;

		for (const rule of source.system.rules) {
			if (rule.type !== 'summon' || rule.id !== '1UC2El0RA02kVmaz' || rule.identifier !== 'stompy')
				continue;
			if (rule.maxActive !== '' || rule.atCap !== 'ask') continue;
			rule.maxActive = '1';
			rule.atCap = 'block';
		}
	}
}
