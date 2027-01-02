import { SYSTEM_ID } from '#system';
import type { Moment } from '#utils/lastsUntil/momentReached.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';
import { MigrationBase, type MigrationContext, type MigrationKind } from '../MigrationBase.js';

function moveToTurnStart(conditions?: Moment[]): boolean {
	if (!Array.isArray(conditions) || conditions.length !== 1) return false;
	const [end] = conditions;
	if (
		end?.kind !== 'turn' ||
		end.boundary !== 'end' ||
		end.clock !== 'holder' ||
		end.span !== 'nextTurn' ||
		end.value != null ||
		end.units != null ||
		(end.predicate && Object.keys(end.predicate).length)
	)
		return false;
	end.boundary = 'start';
	return true;
}

export class Migration130StompyTurnStart extends MigrationBase {
	static override readonly version = 130;
	override readonly version = Migration130StompyTurnStart.version;
	override readonly title = 'Stompy leaves at the start of the summoner’s next turn';
	override readonly kind: MigrationKind = 'content';

	override async updateItem(source: any, parent?: any, context?: MigrationContext): Promise<void> {
		if (source.type !== 'feature' || !Array.isArray(source.system?.rules)) return;
		const id = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(id)) {
			if (id !== 'Compendium.nimble.nimble-class-features.Item.sTNB6EgF2FC5KyQZ') return;
		} else if (source.system.class !== 'songweaver') return;

		const rule = source.system.rules.find(
			(entry: { type: string; id: string; identifier: string }) =>
				entry.type === 'summon' && entry.id === '1UC2El0RA02kVmaz' && entry.identifier === 'stompy',
		);
		if (!moveToTurnStart(rule?.endConditions)) return;
		if (typeof source.system.description === 'string') {
			source.system.description = source.system.description.replace(
				'In combat, he leaves at the end of your next turn.',
				'In combat, he leaves at the start of your next turn.',
			);
		}
		if (!source._id || context?.keeps?.(source) === false) return;

		const casts = parent?.flags?.[SYSTEM_ID]?.activeSummons;
		if (!Array.isArray(casts)) return;
		for (const cast of casts) {
			if (cast.summonIdentifier !== 'stompy' || !cast.sourceUuid?.endsWith(`.Item.${source._id}`))
				continue;
			moveToTurnStart(cast.endConditions);
			const effect = parent.effects?.find(
				(entry: { _id: string }) => entry._id === cast.lifetimeEffectId,
			);
			if (effect?.flags?.[SYSTEM_ID]?.summonLifetime === cast.id)
				moveToTurnStart(effect.system?.lastsUntil);
		}
	}
}
