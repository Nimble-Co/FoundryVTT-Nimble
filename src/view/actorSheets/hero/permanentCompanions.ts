import type { SummonDefinition } from '#utils/summons/summonRules.js';
import { placeOf } from '../shared/placeOf.ts';
import type { ItemLike } from '../shared/sheetSource.ts';
import { type HeroRowView, itemRow } from './heroRows.ts';
import type { HeroActorLike, HeroSheetContext } from './heroSource.ts';

interface CompanionOption {
	id: string;
	label: string;
	rules?: { type?: string; uuid?: string; disabled?: boolean }[];
}

interface PermanentCompanion {
	summon: SummonDefinition;
	label: string;
	canChooseSize: boolean;
	features: ItemLike[];
}

const PLAIN_SIZES = new Set(['small', 'medium', 'large']);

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
			grants.set(item.compendiumSource, item);
	}
	return permanent.map((summon) => {
		const source = actor.items.find((item) => item.id === summon.sourceId);
		const stored = source?.system.levelUpOptions;
		const options: CompanionOption[] = Array.isArray(stored)
			? stored.filter((option) => typeof option?.id === 'string' && Array.isArray(option.rules))
			: [];
		let chosen: CompanionOption | undefined;
		let owned: ItemLike[] = [];
		for (const option of options) {
			const features = (option.rules ?? []).flatMap((rule) => {
				if (rule.type !== 'grantItem' || rule.disabled || !rule.uuid) return [];
				const held = grants.get(rule.uuid);
				return held ? [held] : [];
			});
			if (features.length > owned.length) {
				chosen = option;
				owned = features;
			}
		}
		const size = chosen?.id.replace(/-swap$/, '');
		const base = options.find((option) => option.id === size);
		return {
			summon,
			label: base?.label || chosen?.label || summon.source,
			canChooseSize: !chosen && options.some((option) => PLAIN_SIZES.has(option.id)),
			features: [...new Set(owned)],
		};
	});
}

/** Defend and wound options fire at their own prompts. Show their details and charges without
 * providing an unconditional activation that would skip the trigger. */
export function companionFeatureRow(
	actor: HeroActorLike,
	item: ItemLike,
	context: HeroSheetContext,
): HeroRowView {
	const row = itemRow(actor, item, context);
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
