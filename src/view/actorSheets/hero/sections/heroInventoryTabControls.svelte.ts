import type { HeroInventoryTabProps } from '#types/components/actorSheets/HeroInventoryTab.d.ts';
import { droppedData } from '#utils/documents/droppedData.js';
import { listenForMenuClose } from '../../shared/listenForMenuClose.ts';
import { setOpenRows, setPartyInventory } from '../../shared/sheetUiState.ts';
import { tabRowIds } from '../../shared/tabRowIds.ts';
import type { HeroIntent } from '../heroIntent.ts';

/** The coin menu, the list tabs, and a drop onto the inventory list. Call it while the component starts. */
export function heroInventoryTabControls(
	props: () => HeroInventoryTabProps,
	giveRoot: () => HTMLElement | undefined,
) {
	let giveOpen = $state(false);
	const view = $derived(props().view);
	const ui = $derived(props().ui);
	const rowIds = $derived(tabRowIds(view.groups, view.unusable));
	const allOpen = $derived(rowIds.length > 0 && rowIds.every((id) => ui.openRows.includes(id)));

	$effect(() => {
		const root = giveRoot();
		// The button can go while its menu is open, when nobody is left to give to.
		if (!root) giveOpen = false;
		if (!giveOpen) return;
		return listenForMenuClose(root, () => {
			giveOpen = false;
		});
	});

	return {
		get giveOpen() {
			return giveOpen;
		},
		get allOpen() {
			return allOpen;
		},
		showList(party: boolean) {
			giveOpen = false;
			setPartyInventory(props().ui, party);
		},
		chooseGive(intent: HeroIntent) {
			giveOpen = false;
			void props().perform(intent);
		},
		toggleGive() {
			giveOpen = !giveOpen;
		},
		ondrop(event: DragEvent) {
			if (view.party) return;
			const data = droppedData(event.dataTransfer, 'Item');
			if (!data) return;
			event.preventDefault();
			event.stopPropagation();
			void props().perform({ kind: 'dropItem', data, containerId: '' });
		},
		expandAll() {
			setOpenRows(props().ui, allOpen ? [] : rowIds);
		},
	};
}
