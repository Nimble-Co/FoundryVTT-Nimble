import ChoiceDialog from '#documents/dialogs/ChoiceDialog.svelte.js';
import type { StepItem, StepSource } from '#types/useItemStep.d.ts';
import { userItemName } from '#utils/documents/userItemName.js';
import localize from '#utils/localize.js';
import StepItemWindow from '#view/dialogs/StepItemWindow.svelte';

const ICON = 'fa-solid fa-share-from-square';

/** A spell also has its tier and school, so the window can show one tier at a time. */
function optionOf(item: StepItem) {
	const { id, img, type, system } = item;
	const option = { id, name: userItemName(item), img: img ?? null };
	if (type !== 'spell' || typeof system?.tier !== 'number') return option;
	const info = system.school ? localize(`NIMBLE.spells.schools.${system.school}`) : undefined;
	return { ...option, tier: system.tier, ...(info ? { info } : {}) };
}

/** Asks the player which of the items a Use an Item step uses. Null when they close it. */
export async function openStepItemWindow(
	source: StepSource,
	items: StepItem[],
): Promise<StepItem | null> {
	const title = userItemName(source);
	const dialog = new ChoiceDialog<string>(source.actor ?? {}, {
		component: StepItemWindow,
		icon: ICON,
		title,
		data: {
			title,
			icon: ICON,
			items: items.map(optionOf),
		},
	});
	await dialog.render(true);
	const id = await dialog.promise;
	return items.find((item) => item.id === id) ?? null;
}
