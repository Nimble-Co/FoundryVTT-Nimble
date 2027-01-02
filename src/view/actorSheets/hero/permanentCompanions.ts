import companionOptions, { companionAbilityName } from '#utils/summons/companionOptions.ts';
import type { SummonDefinition } from '#utils/summons/summonRules.js';
import { toSnapshotId } from '../../../migration/compendiumSourceId.ts';
import { placeOf } from '../shared/placeOf.ts';
import type { ItemLike } from '../shared/sheetSource.ts';
import { type HeroRowView, itemRow } from './heroRows.ts';
import type { HeroActorLike, HeroSheetContext } from './heroSource.ts';

interface PermanentCompanion {
	summon: SummonDefinition;
	label: string;
	canChooseSize: boolean;
	trades: { id: string; label: string }[];
	features: ItemLike[];
}

export function isPermanentCompanion(summon: SummonDefinition): boolean {
	return summon.rules.broughtIn === 'permanent' && summon.rules.presence === 'abstracted';
}

/** A permanent companion's options grant ordinary features to its hero. The plain and
 * replacement choices share a size, but only the grants actually on the sheet belong here. */
export function permanentCompanions(actor: HeroActorLike): PermanentCompanion[] {
	const permanent = (actor.system.summons ?? []).filter(isPermanentCompanion);
	if (!permanent.length) return [];
	const grants = new Map<string, ItemLike>();
	for (const item of actor.items) {
		if (item.type === 'feature' && item.compendiumSource && !item.replacedBy)
			grants.set(toSnapshotId(item.compendiumSource) ?? item.compendiumSource, item);
	}
	const counts = new Map<string, number>();
	return permanent
		.filter((summon) => {
			if (!summon.identifier || summon.resolvedMax === null) return true;
			const count = counts.get(summon.identifier) ?? 0;
			counts.set(summon.identifier, count + 1);
			return count < summon.resolvedMax;
		})
		.map((summon) => {
			const source = actor.items.find((item) => item.id === summon.sourceId);
			const { choices, base, chosen, trades } = companionOptions(source?.system.levelUpOptions, [
				...grants.keys(),
			]);
			const features = (chosen?.grants ?? []).flatMap(
				(uuid) => grants.get(toSnapshotId(uuid) ?? uuid) ?? [],
			);
			return {
				summon,
				label: base?.label || summon.source,
				canChooseSize: !chosen && choices.length > 0,
				trades,
				features,
			};
		});
}

/** Defend and wound options fire at their own prompts. Show their details and charges without
 * providing an unconditional activation that would skip the trigger. */
export function companionFeatureRow(
	actor: HeroActorLike,
	item: ItemLike,
	context: HeroSheetContext,
	companionLabel: string,
): HeroRowView {
	const row = itemRow(
		actor,
		{ ...item, name: companionAbilityName(item.name, companionLabel) },
		context,
	);
	if (placeOf(item) !== 'passive') return row;
	return {
		...row,
		cost: { uses: row.cost.uses },
		facts: row.facts.filter(
			([label]) => label !== context.localize('NIMBLE.actorSheet.shared.facts.cost'),
		),
		use: null,
		choice: null,
	};
}
