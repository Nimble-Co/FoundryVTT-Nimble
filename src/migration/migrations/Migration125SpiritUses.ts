import { SYSTEM_ID } from '#system';
import { isCompendiumId, toPackSourceId } from '../compendiumSourceId.js';
import { MigrationBase, type MigrationKind } from '../MigrationBase.js';

class Migration125SpiritUses extends MigrationBase {
	static override readonly version = 125;
	override readonly version = Migration125SpiritUses.version;
	override readonly title = 'Lifebinding Spirit uses';
	override readonly kind: MigrationKind = 'content';

	override async updateActor(source: any): Promise<void> {
		const casts = source.flags?.[SYSTEM_ID]?.activeSummons;
		if (!Array.isArray(casts)) return;
		for (const cast of casts) {
			if (cast.summonIdentifier !== 'lifebinding-spirit') continue;
			if (cast.heals && !cast.usePools) {
				cast.usePools = [
					{ identifier: 'heals', ...cast.heals, unit: 'heal', dismissWhenEmpty: true },
				];
				delete cast.heals;
				cast.appliedDeltas ??= [{ operation: 'increaseDieSize', value: 1, maxDieFaces: 12 }];
			}
			const effect = source.effects?.find(
				(entry: { _id: string }) => entry._id === cast.lifetimeEffectId,
			);
			const endings = effect?.system?.lastsUntil;
			if (!Array.isArray(endings)) continue;
			for (const ending of endings) {
				if (ending.event === 'rest') ending.event = 'safeRest';
			}
			cast.endConditions = endings;
		}
	}

	override async updateItem(source: any): Promise<void> {
		const id = toPackSourceId(this.getSourceId(source));
		const rules = source.system?.rules;
		if (!Array.isArray(rules)) return;
		const isSpell = source.type === 'spell';
		if (!isSpell && source.type !== 'feature') return;
		if (isCompendiumId(id)) {
			if (isSpell) {
				if (
					id !== 'Compendium.nimble.nimble-spells.Item.KICmDNpyNoMuZ20E' &&
					id !== 'Compendium.nimble.spells.Item.KICmDNpyNoMuZ20E'
				)
					return;
			} else if (id !== 'Compendium.nimble.nimble-class-features.Item.n6Df3QpL8sV1xR2M') return;
		} else if (source.name?.trim().toLowerCase() !== 'lifebinding spirit') return;

		if (isSpell) {
			const summon = rules.find(
				(rule) => rule.type === 'summon' && rule.identifier === 'lifebinding-spirit',
			);
			if (summon && !summon.usePools?.length) {
				const scaling = source.system.scaling;
				const deltas = scaling?.mode === 'upcast' ? scaling.deltas : null;
				const addUses =
					Array.isArray(deltas) && !deltas.some((delta) => delta.operation === 'addUses');
				if (addUses) deltas.push({ operation: 'addUses', poolIdentifier: 'heals', value: 1 });
				const max = addUses ? '@castManaSpent - @upcastSteps' : '@castManaSpent';
				summon.usePools = [{ identifier: 'heals', max, unit: 'heal', dismissWhenEmpty: true }];
				for (const ending of summon.endConditions ?? []) {
					if (ending.event === 'rest') ending.event = 'safeRest';
				}
			}
			return;
		}
		const need = rules.find(
			(rule) => rule.type === 'needsSummon' && rule.summonIdentifier === 'lifebinding-spirit',
		);
		if (!need) return;
		need.scaleWithSummon ??= true;
		const effects = source.system.activation?.effects;
		if (!Array.isArray(effects)) return;
		const options = effects.filter((node) => !node.parentNode && node.type === 'healing');
		const heal =
			options.find((node) => node.id === 'mC5yTn9BvK2xQh7L') ??
			(options.length === 1 ? options[0] : null);
		if (heal && !heal.usePool) heal.usePool = { source: 'summon', identifier: 'heals' };
	}
}

export { Migration125SpiritUses };
