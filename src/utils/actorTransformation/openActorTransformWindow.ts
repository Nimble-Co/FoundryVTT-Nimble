import ChoiceDialog from '#documents/dialogs/ChoiceDialog.svelte.js';
import type { TransformableActor } from '#types/actorTransformation.d.ts';
import type { ActorTransformDialogChoice } from '#types/components/ActorTransformDialog.d.ts';
import localize from '#utils/localize.js';
import ActorTransformDialog from '../../view/dialogs/ActorTransformDialog.svelte';
import { actorTransformationRefusal } from './actorTransformationRefusal.js';
import { ACTOR_TRANSFORM } from './actorTransformControls.js';
import { startActorTransformation } from './startActorTransformation.js';
import { warnRefusal } from './warnRefusal.js';

/** The open window of each actor, by its uuid. */
const windows = new Map<string, ChoiceDialog<ActorTransformDialogChoice>>();

/** Opens the Transform window, then turns the actor into the creature that the user chose. */
export async function openActorTransformWindow(
	actor: TransformableActor,
	creature?: TransformableActor | null,
): Promise<void> {
	const refusal = actorTransformationRefusal(actor, creature);
	if (refusal) {
		warnRefusal(refusal, actor);
		return;
	}

	await windows.get(actor.uuid)?.close();
	const dialog = new ChoiceDialog<ActorTransformDialogChoice>(actor, {
		component: ActorTransformDialog,
		icon: ACTOR_TRANSFORM.icon,
		title: localize('NIMBLE.transformation.title', { name: actor.name }),
		width: 680,
		height: 540,
		resizable: true,
		classes: ['nimble-transform-window'],
		data: { creature },
	});
	windows.set(actor.uuid, dialog);
	await dialog.render(true);
	const choice = await dialog.promise;
	if (windows.get(actor.uuid) === dialog) windows.delete(actor.uuid);
	if (!choice) return;

	const refused = await startActorTransformation(actor, choice);
	if (refused) warnRefusal(refused, actor);
}
