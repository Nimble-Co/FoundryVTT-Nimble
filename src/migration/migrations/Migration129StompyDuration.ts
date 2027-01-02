import { SYSTEM_ID } from '#system';
import type { Moment } from '#utils/lastsUntil/momentReached.js';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';
import { MigrationBase, type MigrationContext, type MigrationKind } from '../MigrationBase.js';

function updateOriginalDuration(conditions?: Moment[]): boolean {
	if (!Array.isArray(conditions) || conditions.length !== 1) return false;
	const [end] = conditions;
	if (
		end?.kind !== 'time' ||
		end.value !== 1 ||
		end.units !== 'rounds' ||
		(end.predicate && Object.keys(end.predicate).length)
	)
		return false;

	Object.assign(end, {
		kind: 'turn',
		boundary: 'end',
		clock: 'holder',
		span: 'nextTurn',
		value: null,
		units: null,
	});
	return true;
}

export class Migration129StompyDuration extends MigrationBase {
	static override readonly version = 129;
	override readonly version = Migration129StompyDuration.version;
	override readonly title = 'Stompy lasts through the summoner’s next turn';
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
		if (!updateOriginalDuration(rule?.endConditions)) return;
		if (typeof source.system.description === 'string') {
			source.system.description = source.system.description.replace(
				'Summon a huge hill giant for 1 round. As he enters',
				'Summon a huge hill giant for 1 round. In combat, he leaves at the end of your next turn. As he enters',
			);
		}
		if (!source._id || context?.keeps?.(source) === false) return;

		const casts = parent?.flags?.[SYSTEM_ID]?.activeSummons;
		if (!Array.isArray(casts)) return;
		for (const cast of casts) {
			if (cast.summonIdentifier !== 'stompy' || !cast.sourceUuid?.endsWith(`.Item.${source._id}`))
				continue;
			updateOriginalDuration(cast.endConditions);
			const effect = parent.effects?.find(
				(entry: { _id: string }) => entry._id === cast.lifetimeEffectId,
			);
			if (effect?.flags?.[SYSTEM_ID]?.summonLifetime === cast.id)
				updateOriginalDuration(effect.system?.lastsUntil);
		}
	}
}
