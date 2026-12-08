import ChoiceDialog from '#documents/dialogs/ChoiceDialog.svelte.js';
import type {
	ActorTransformAnswers,
	ActorTransformQuestion,
} from '#types/actorTransformation.d.ts';
import ActorTransformCreatureWindow from '../../view/dialogs/ActorTransformCreatureWindow.svelte';
import { ACTOR_TRANSFORM } from './actorTransformControls.js';

/**
 * Asks the player which creature each transformation effect of a use makes, and which features to
 * choose it gives. Null when they close it.
 */
export async function openActorTransformCreatureWindow(
	actor: object,
	{ title, questions }: { title: string; questions: ActorTransformQuestion[] },
): Promise<ActorTransformAnswers | null> {
	const dialog = new ChoiceDialog<ActorTransformAnswers>(actor, {
		component: ActorTransformCreatureWindow,
		icon: ACTOR_TRANSFORM.icon,
		title,
		data: { title, questions },
	});
	await dialog.render(true);
	return dialog.promise;
}
