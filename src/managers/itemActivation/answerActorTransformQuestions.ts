import type {
	ActorTransformAnswers,
	ActorTransformCreatureAnswers,
	ActorTransformCreatureOption,
	ActorTransformFeatureAnswers,
	ActorTransformQuestion,
} from '#types/actorTransformation.d.ts';
import type { EffectNode } from '#types/effectTree.js';
import { findNodeById } from '../../utils/treeManipulation/findNodeById.js';

interface ActorTransformChoice {
	/** The effects of the activation. The answers go on the node of each question. */
	effects: EffectNode[];
	questions: ActorTransformQuestion[];
	/** The answers of the use window, when it asked. */
	answered?: ActorTransformAnswers;
	/** Asks the questions that are still open. */
	ask(open: ActorTransformQuestion[]): Promise<ActorTransformAnswers | null>;
}

const pickOf = (
	{ nodeId, options }: ActorTransformQuestion,
	answers: ActorTransformCreatureAnswers | null | undefined,
): ActorTransformCreatureOption | undefined =>
	options.length === 1 ? options[0] : options.find(({ uuid }) => uuid === answers?.[nodeId]);

/** The chosen features that the question offered, no more than its limit. */
function featuresOf(
	{ nodeId, features }: ActorTransformQuestion,
	answers: ActorTransformFeatureAnswers | null | undefined,
): string[] | undefined {
	const chosen = answers?.[nodeId];
	if (!features || !chosen) return undefined;
	const offered = new Set(features.options.map(({ uuid }) => uuid));
	return [...new Set(chosen)].filter((uuid) => offered.has(uuid)).slice(0, features.max);
}

const isOpen = (question: ActorTransformQuestion, answered: ActorTransformAnswers | undefined) =>
	(question.options.length > 0 && !pickOf(question, answered?.formCreatures)) ||
	(!!question.features && !featuresOf(question, answered?.formFeatures));

/**
 * Puts the chosen creature and the chosen features of each question on its node. A question with one
 * creature needs no pick, and one with none is a Form with no creature. Features to choose always ask,
 * also on a quick use, and the player can choose none. False when the player closes the window.
 */
export async function answerActorTransformQuestions({
	effects,
	questions,
	answered,
	ask,
}: ActorTransformChoice): Promise<boolean> {
	const open = questions.filter((question) => isOpen(question, answered));
	const answers = open.length ? await ask(open) : null;
	if (open.length && !answers) return false;

	for (const question of questions) {
		const node = findNodeById(effects, question.nodeId);
		if (question.options.length) {
			const pick =
				pickOf(question, answered?.formCreatures) ?? pickOf(question, answers?.formCreatures);
			if (!pick) return false;
			if (node?.type === 'applyEffect') {
				node.formCreature = { uuid: pick.uuid, name: pick.name, img: pick.img };
			}
		}
		if (question.features && node?.type === 'applyEffect') {
			node.formFeatures =
				featuresOf(question, answered?.formFeatures) ??
				featuresOf(question, answers?.formFeatures) ??
				[];
		}
	}
	return true;
}
