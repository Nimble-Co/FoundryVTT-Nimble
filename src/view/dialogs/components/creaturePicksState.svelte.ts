import type {
	ActorTransformCreatureAnswers,
	ActorTransformQuestion,
} from '#types/actorTransformation.d.ts';

/**
 * The creature picks of a use window: the Forms from a list of two or more creatures, each with the
 * first creature picked at the start. A Form with one creature or none needs no pick.
 */
export function createCreaturePicksState(all: readonly ActorTransformQuestion[] = []) {
	const questions = all.filter(({ options }) => options.length > 1);
	const answers = $state<ActorTransformCreatureAnswers>(
		Object.fromEntries(questions.map(({ nodeId, options }) => [nodeId, options[0]?.uuid ?? ''])),
	);
	return {
		questions,
		/** The uuid of the picked creature, by the id of each node. */
		answers,
		pick(nodeId: string, uuid: string) {
			answers[nodeId] = uuid;
		},
		/** The picks as the window submits them: none when it asked nothing. */
		get submitted(): { formCreatures?: ActorTransformCreatureAnswers } {
			return questions.length ? { formCreatures: { ...answers } } : {};
		},
	};
}

export type CreaturePicksState = ReturnType<typeof createCreaturePicksState>;
