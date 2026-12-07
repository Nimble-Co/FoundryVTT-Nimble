import ChoiceDialog from '#documents/dialogs/ChoiceDialog.svelte.js';
import type { FormCreatureAnswers, FormQuestion } from '#types/transformation.d.ts';
import FormCreatureWindow from '../../view/dialogs/FormCreatureWindow.svelte';
import { TRANSFORM } from './transformControls.js';

/** Asks the player which creature each transformation effect of a use makes. Null when they close it. */
export async function openFormCreatureWindow(
	actor: object,
	{ title, questions }: { title: string; questions: FormQuestion[] },
): Promise<FormCreatureAnswers | null> {
	const dialog = new ChoiceDialog<FormCreatureAnswers>(actor, {
		component: FormCreatureWindow,
		icon: TRANSFORM.icon,
		title,
		data: { title, questions },
	});
	await dialog.render(true);
	return dialog.promise;
}
