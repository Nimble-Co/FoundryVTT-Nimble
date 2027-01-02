import { SYSTEM_ID } from '#system';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';
import { MigrationBase, type MigrationKind } from '../MigrationBase.js';

export class Migration126GreaterShadow extends MigrationBase {
	static override readonly version = 126;
	override readonly version = Migration126GreaterShadow.version;
	override readonly title = 'Greater Shadow summons';
	override readonly kind: MigrationKind = 'content';

	override async updateItem(source: any): Promise<void> {
		if (source.type !== 'spell' || !Array.isArray(source.system?.rules)) return;
		const id = toPackSourceId(this.getSourceId(source));
		if (
			isCompendiumId(id)
				? id !== 'Compendium.nimble.nimble-spells.Item.Oe41zMBUmMcNGZjE' &&
					id !== 'Compendium.nimble.spells.Item.Oe41zMBUmMcNGZjE'
				: source.name !== 'Greater Shadow'
		)
			return;
		const rule = source.system.rules.find(
			(entry: { type: string; identifier: string }) =>
				entry.type === 'summon' && entry.identifier === 'greater-shadow',
		);
		if (!rule) return;
		if (!rule.deathSummonUuid) {
			rule.deathSummonUuid = `Compendium.${SYSTEM_ID}.nimble-spells.Item.ho2KADcmQWWTeYR0`;
			rule.deathSummonCount = '5 + @upcastSteps';
			rule.deathSummonRange = 8;
		}
		rule.attackDicePerUpcast ??= 1;
		if (!source.system.scaling || source.system.scaling.mode === 'none') {
			source.system.scaling = { mode: 'upcast', deltas: [], choices: null };
		}
	}
}
