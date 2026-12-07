import type { EffectNode } from '#types/effectTree.js';
import type {
	FormCreatureAnswers,
	FormCreatureOption,
	FormQuestion,
} from '#types/transformation.d.ts';
import { findNodeById } from '../../utils/treeManipulation/findNodeById.js';

interface CreatureChoice {
	/** The effects of the activation. The pick goes on the node of each question. */
	effects: EffectNode[];
	questions: FormQuestion[];
	/** The picks of the use window, when it asked. */
	answered?: FormCreatureAnswers;
	/** Asks for the questions that are still open. */
	ask(open: FormQuestion[]): Promise<FormCreatureAnswers | null>;
}

const pickOf = (
	{ nodeId, options }: FormQuestion,
	answers: FormCreatureAnswers | null | undefined,
): FormCreatureOption | undefined =>
	options.length === 1 ? options[0] : options.find(({ uuid }) => uuid === answers?.[nodeId]);

/**
 * Puts the chosen creature of each question on its node. A question with one option needs no
 * pick, and one with none is a Form with no creature. False when the player closes the window.
 */
export async function chooseFormCreatures({
	effects,
	questions,
	answered,
	ask,
}: CreatureChoice): Promise<boolean> {
	const asked = questions.filter((question) => question.options.length > 0);
	const open = asked.filter((question) => !pickOf(question, answered));
	const answers = open.length ? await ask(open) : null;
	if (open.length && !answers) return false;

	for (const question of asked) {
		const pick = pickOf(question, answered) ?? pickOf(question, answers);
		if (!pick) return false;
		const node = findNodeById(effects, question.nodeId);
		if (node?.type === 'applyEffect') {
			node.formCreature = { uuid: pick.uuid, name: pick.name, img: pick.img };
		}
	}
	return true;
}
