import type {
	CompanionSelection,
	LevelUpCompanionProps,
} from '#types/components/ClassFeatureSelection.d.ts';

export function createCompanionState(props: () => LevelUpCompanionProps) {
	const selection: CompanionSelection = $derived(
		props().companion.get(props().featureUuid) ?? { name: '', creature: '', swaps: new Map() },
	);
	const picks = $derived(props().companion.picks(props().option.config));
	const items = $derived(
		picks.items.map((pick) => ({
			...pick,
			content: foundry.applications.ux.TextEditor.implementation.enrichHTML(pick.description),
		})),
	);
	const commonLevel = $derived(
		items.every((item) => item.level === items[0].level) ? items[0]?.level : undefined,
	);
	const replacements = $derived(new Map([...selection.swaps].map(([id, uuid]) => [uuid, id])));

	function update(patch: Partial<CompanionSelection>) {
		props().companion.update(props().featureUuid, { ...selection, ...patch });
	}

	// The level-up plan records the original owned item id first, even though the
	// player chooses it from the incoming ability's row.
	function replace(uuid: string, id: string) {
		const swaps = new Map(selection.swaps);
		const previous = replacements.get(uuid);
		if (previous) swaps.delete(previous);
		if (id) swaps.set(id, uuid);
		update({ swaps });
	}

	return {
		get selection() {
			return selection;
		},
		get group() {
			return picks.group;
		},
		get items() {
			return items;
		},
		get commonLevel() {
			return commonLevel;
		},
		get replacements() {
			return replacements;
		},
		update,
		replace,
	};
}
