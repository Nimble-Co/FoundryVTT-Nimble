import ChoiceDialog from '#documents/dialogs/ChoiceDialog.svelte.js';
import type { StepItem, StepSource } from '#types/useItemStep.d.ts';
import StepItemWindow from '#view/dialogs/StepItemWindow.svelte';

/** Asks the player which of the items a Use an Item step uses. Null when they close it. */
const ICON = 'fa-solid fa-share-from-square';

export async function openStepItemWindow(
	source: StepSource,
	items: StepItem[],
): Promise<StepItem | null> {
	const dialog = new ChoiceDialog<string>(source.actor ?? {}, {
		component: StepItemWindow,
		icon: ICON,
		title: source.name,
		data: {
			title: source.name,
			icon: ICON,
			items: items.map(({ id, name, img }) => ({ id, name, img: img ?? null })),
		},
	});
	await dialog.render(true);
	const id = await dialog.promise;
	return items.find((item) => item.id === id) ?? null;
}
