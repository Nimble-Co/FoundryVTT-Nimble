import { SYSTEM_ID } from '#system';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';
import { MigrationBase, type MigrationKind } from '../MigrationBase.js';

const invocations = [
	{ id: 'rsweKrsF43vLf3nt', name: 'Shadow Magus', rule: 'magusCommand' },
	{ id: '3jOQK87BBM5woiYT', name: 'Shadow Rush', rule: 'rushCommand' },
	{ id: 'dcby9Vc0Qqn3xSlP', name: 'Swarming Shadows', rule: 'swarmCommand' },
];

export class Migration127SummonCommands extends MigrationBase {
	static override readonly version = 127;
	override readonly version = Migration127SummonCommands.version;
	override readonly title = 'Shadow minion commands';
	override readonly kind: MigrationKind = 'content';

	override async updateItem(source: any): Promise<void> {
		if (source.type !== 'feature' || !Array.isArray(source.system?.rules)) return;
		const id = toPackSourceId(this.getSourceId(source));
		const match = invocations.find((entry) =>
			isCompendiumId(id)
				? id === `Compendium.nimble.nimble-class-features.Item.${entry.id}`
				: source.system.class === 'shadowmancer' && source.name === entry.name,
		);
		if (
			!match ||
			source.system.rules.some(
				(entry: { id: string; type: string; summonIdentifier?: string }) =>
					entry.id === match.rule ||
					(entry.type === 'modifySummonCommand' && entry.summonIdentifier === 'shadow-minion'),
			)
		)
			return;
		source.system.rules.push({
			type: 'modifySummonCommand',
			disabled: false,
			id: match.rule,
			identifier: '',
			label: source.name,
			predicate: {},
			priority: 1,
			summonIdentifier: 'shadow-minion',
			dieFaces: match.rule === 'magusCommand' ? 10 : null,
			reachBonus: match.rule === 'magusCommand' ? 4 : 0,
			sacrifice: match.rule === 'rushCommand',
			summonOnMaxUuid:
				match.rule === 'swarmCommand'
					? `Compendium.${SYSTEM_ID}.nimble-spells.Item.ho2KADcmQWWTeYR0`
					: '',
		});
	}
}
