import type { NimbleFeatureItem } from '#documents/item/feature.js';
import type { ClassFeatureIndex } from '#utils/classProgression/getClassFeatures.ts';
import {
	type FeatureGroupReplacements,
	replacedOption,
} from '#utils/optionSwap/featureGroupReplacements.ts';
import isLevelUpOptionApplicable from '#utils/optionSwap/isLevelUpOptionApplicable.ts';

import companionOptions, { companionAbilityName } from '#utils/summons/companionOptions.ts';
import loadOptionSubItems from './LevelUpFeatureOptionPicker.utils.ts';

/**
 * Creates reactive state for the LevelUpFeatureOptionPicker component.
 *
 * Derives the level-applicable options, auto-selects the sole option when only one
 * applies, lazily loads the selected option's sub-item pool from the packs, and
 * auto-selects sub-items when the available count exactly matches the required count.
 */
/** What the picker reads, each as a getter so the state follows the props. */
export interface FeatureOptionPickerInput {
	feature: () => NimbleFeatureItem;
	classIdentifier: () => string;
	levelingTo: () => number;
	selectedOptionId: () => string | null;
	selectedSubItemUuids: () => string[];
	ownedItemUuids: () => ReadonlySet<string>;
	classFeatureIndex: () => ClassFeatureIndex | null;
	featureGroupReplacements: () => FeatureGroupReplacements;
	/** the picks that another picker of the window holds */
	pickedElsewhere: () => ReadonlySet<string>;
	onSelect: (optionId: string) => void;
	onSubItemSelect: (uuid: string) => void;
}

export function createFeatureOptionPickerState({
	feature: getFeature,
	classIdentifier: getClassIdentifier,
	levelingTo: getLevelingTo,
	selectedOptionId: getSelectedOptionId,
	selectedSubItemUuids: getSelectedSubItemUuids,
	ownedItemUuids: getOwnedItemUuids,
	classFeatureIndex: getClassFeatureIndex,
	featureGroupReplacements: getFeatureGroupReplacements,
	pickedElsewhere: getPickedElsewhere,
	onSelect,
	onSubItemSelect,
}: FeatureOptionPickerInput) {
	const options = $derived(
		(getFeature().system.levelUpOptions ?? [])
			.filter((opt) => isLevelUpOptionApplicable(opt, getLevelingTo()))
			.map((opt) => replacedOption(opt, getFeatureGroupReplacements())),
	);
	const previews = $derived.by(() => {
		if (!options.length || !options.every((option) => option.companion)) return null;
		const { choices } = companionOptions(options, []);
		return Promise.all(
			choices.map(async (choice) => {
				const config = choice.companion!;
				const abilities = await Promise.all(
					[...choice.grants, ...config.abilities].map(async (uuid) => {
						const item = await fromUuid(uuid as `Item.${string}`);
						if (item?.type !== 'feature') throw new Error(`Missing feature ${uuid}`);
						const grant = item as NimbleFeatureItem;
						return {
							grant,
							uuid,
							name: companionAbilityName(grant.name, choice.label),
							img: grant.img,
							extra: !choice.grants.includes(uuid),
							description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
								grant.system.description ?? '',
							),
						};
					}),
				);
				return { choice, config, abilities };
			}),
		);
	});
	const isSingleOption = $derived(options.length === 1 && !previews);
	const selectedOption = $derived(options.find((o) => o.id === getSelectedOptionId()) ?? null);
	const subSelectionCount = $derived(selectedOption?.selectionCount ?? 1);
	const hasSubSelection = $derived((selectedOption?.selectionGroups?.length ?? 0) > 0);

	$effect(() => {
		if (isSingleOption && getSelectedOptionId() !== options[0].id) {
			onSelect(options[0].id);
		}
	});

	let loadedSubItems = $state<NimbleFeatureItem[]>([]);
	let subItemsLoading = $state(false);

	$effect(() => {
		const option = selectedOption;
		const owned = getOwnedItemUuids();
		const classId = getClassIdentifier();
		const index = getClassFeatureIndex();

		if (!option?.selectionGroups?.length) {
			loadedSubItems = [];
			subItemsLoading = false;
			return;
		}

		let isCurrent = true;
		subItemsLoading = true;
		loadOptionSubItems(index, classId, option.selectionGroups, owned)
			.then((items) => {
				if (!isCurrent) return;
				loadedSubItems = items;
				subItemsLoading = false;
			})
			.catch(() => {
				if (isCurrent) subItemsLoading = false;
			});

		return () => {
			isCurrent = false;
		};
	});

	// Nothing to offer: the hero has every member, or other pickers of the window took the rest.
	const isExhausted = $derived(
		hasSubSelection &&
			!subItemsLoading &&
			getSelectedSubItemUuids().length === 0 &&
			loadedSubItems.every((item) => getPickedElsewhere().has(item.uuid ?? '')),
	);
	const replacementSource = $derived(
		(
			(getFeature().system.levelUpOptions ?? []).find((opt) => opt.id === getSelectedOptionId())
				?.selectionGroups ?? []
		)
			.map((group) => getFeatureGroupReplacements().get(group)?.source)
			.find(Boolean) ?? null,
	);

	const selectedSubItems = $derived(
		loadedSubItems.filter((i) => getSelectedSubItemUuids().includes(i.uuid ?? '')),
	);

	// Auto-select the sub-item(s) when the number of available choices exactly matches the
	// required count — e.g. the last remaining Weapon Mastery at level 14. The player shouldn't
	// have to click the only option left. Mirrors the auto-select behaviour of fixed selection
	// groups (createClassFeatureSelectionState), and the guard against already-selected uuids
	// prevents the effect from looping once the selection has been applied.
	// A pick of another picker of the window is skipped, not counted out of the pool, so an
	// unpick there is not undone by an auto-select here.
	$effect(() => {
		if (subItemsLoading) return;
		if (loadedSubItems.length === 0) return;
		if (loadedSubItems.length !== subSelectionCount) return;
		const selected = getSelectedSubItemUuids();
		const elsewhere = getPickedElsewhere();
		for (const item of loadedSubItems) {
			const uuid = item.uuid ?? '';
			if (!selected.includes(uuid) && !elsewhere.has(uuid)) onSubItemSelect(uuid);
		}
	});

	return {
		get previews() {
			return previews;
		},
		get options() {
			return options;
		},
		get isSingleOption() {
			return isSingleOption;
		},
		get selectedOption() {
			return selectedOption;
		},
		get subSelectionCount() {
			return subSelectionCount;
		},
		get hasSubSelection() {
			return hasSubSelection;
		},
		get loadedSubItems() {
			return loadedSubItems;
		},
		get isExhausted() {
			return isExhausted;
		},
		get replacementSource() {
			return replacementSource;
		},
		get subItemsLoading() {
			return subItemsLoading;
		},
		get selectedSubItems() {
			return selectedSubItems;
		},
	};
}
