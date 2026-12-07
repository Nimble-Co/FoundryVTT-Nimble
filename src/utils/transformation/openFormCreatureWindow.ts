import ChoiceDialog from '#documents/dialogs/ChoiceDialog.svelte.js';
import type { FormAnswers, FormQuestion } from '#types/transformation.d.ts';
import FormCreatureWindow from '../../view/dialogs/FormCreatureWindow.svelte';
import { TRANSFORM } from './transformControls.js';

/**
 * Asks the player which creature each transformation effect of a use makes, and which features to
 * choose it gives. Null when they close it.
 */
export async function openFormCreatureWindow(
	actor: object,
	{ title, questions }: { title: string; questions: FormQuestion[] },
): Promise<FormAnswers | null> {
	const dialog = new ChoiceDialog<FormAnswers>(actor, {
		component: FormCreatureWindow,
		icon: TRANSFORM.icon,
		title,
		data: { title, questions },
	});
	await dialog.render(true);
	return dialog.promise;
}
