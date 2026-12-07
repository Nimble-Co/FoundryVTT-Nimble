import type { HeroInventoryTabProps } from '#types/components/actorSheets/HeroInventoryTab.d.ts';
import { droppedData } from '#utils/documents/droppedData.js';
import { setOpenRows, setPartyInventory } from '../../shared/sheetUiState.ts';
import { tabRowIds } from '../../shared/tabRowIds.ts';
import type { HeroIntent } from '../heroIntent.ts';

/** The coin menu, the list tabs, and a drop onto the inventory list. Call it while the component starts. */
export function heroInventoryTabControls(props: () => HeroInventoryTabProps, menuId: () => string) {
	let giveOpen = $state(false);
	const view = $derived(props().view);
	const ui = $derived(props().ui);
	const rowIds = $derived(tabRowIds(view.groups, view.unusable));
	const allOpen = $derived(rowIds.length > 0 && rowIds.every((id) => ui.openRows.includes(id)));

	$effect(() => {
		if (!giveOpen) return;
		const button = document.getElementById(`${menuId()}-give-coins`);
		const menu = () => document.getElementById(`${menuId()}-give-coins-menu`);
		const closeFrom = (event: Event) => {
			const target = event.target;
			if (!(target instanceof Node)) return;
			if (button?.contains(target) || menu()?.contains(target)) return;
			giveOpen = false;
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			button?.focus();
			giveOpen = false;
		};
		document.addEventListener('pointerdown', closeFrom, true);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('pointerdown', closeFrom, true);
			document.removeEventListener('keydown', onKey);
		};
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
