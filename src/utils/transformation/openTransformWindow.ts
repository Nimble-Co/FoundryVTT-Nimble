import ChoiceDialog from '#documents/dialogs/ChoiceDialog.svelte.js';
import type { TransformChoice } from '#types/components/TransformDialog.d.ts';
import type { TransformableActor } from '#types/transformation.d.ts';
import localize from '#utils/localize.js';
import TransformDialog from '../../view/dialogs/TransformDialog.svelte';
import { startTransformation } from './startTransformation.js';
import { transformationRefusal } from './transformationRefusal.js';
import { TRANSFORM } from './transformControls.js';
import { warnRefusal } from './warnRefusal.js';

/** The open window of each actor, by its uuid. */
const windows = new Map<string, ChoiceDialog<TransformChoice>>();

/** Opens the Transform window, then turns the actor into the creature that the user chose. */
export async function openTransformWindow(
	actor: TransformableActor,
	creature?: TransformableActor | null,
): Promise<void> {
	const refusal = transformationRefusal(actor, creature);
	if (refusal) {
		warnRefusal(refusal, actor);
		return;
	}

	await windows.get(actor.uuid)?.close();
	const dialog = new ChoiceDialog<TransformChoice>(actor, {
		component: TransformDialog,
		icon: TRANSFORM.icon,
		title: localize('NIMBLE.transformation.title', { name: actor.name }),
		width: 375,
		data: { creature },
	});
	windows.set(actor.uuid, dialog);
	await dialog.render(true);
	const choice = await dialog.promise;
	if (windows.get(actor.uuid) === dialog) windows.delete(actor.uuid);
	if (!choice) return;

	const refused = await startTransformation(actor, choice);
	if (refused) warnRefusal(refused, actor);
}
