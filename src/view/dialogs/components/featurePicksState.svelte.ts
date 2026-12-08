import type {
	ActorTransformFeatureAnswers,
	ActorTransformQuestion,
} from '#types/actorTransformation.d.ts';
import localize from '#utils/localize.js';

type FeatureQuestion = ActorTransformQuestion & Required<Pick<ActorTransformQuestion, 'features'>>;

/**
 * The features to choose of a use window: for each Form that has them, up to its limit, with none
 * chosen at first. At the limit the others are greyed until the player unticks one.
 */
export function createFeaturePicksState(all: readonly ActorTransformQuestion[] = []) {
	const questions = all.filter((question): question is FeatureQuestion => !!question.features);
	const chosen = $state<ActorTransformFeatureAnswers>(
		Object.fromEntries(questions.map(({ nodeId }) => [nodeId, []])),
	);
	const maxOf = (nodeId: string) =>
		questions.find((question) => question.nodeId === nodeId)?.features.max ?? 0;
	const isChosen = (nodeId: string, uuid: string) => !!chosen[nodeId]?.includes(uuid);

	return {
		questions,
		isChosen,
		isGreyed(nodeId: string, uuid: string) {
			return !isChosen(nodeId, uuid) && (chosen[nodeId]?.length ?? 0) >= maxOf(nodeId);
		},
		limitText({ features }: FeatureQuestion) {
			return localize('NIMBLE.transformation.featuresToChoose.chooseUpTo', {
				count: String(features.max),
			});
		},
		toggle(nodeId: string, uuid: string) {
			const now = chosen[nodeId] ?? [];
			if (isChosen(nodeId, uuid)) chosen[nodeId] = now.filter((each) => each !== uuid);
			else if (now.length < maxOf(nodeId)) chosen[nodeId] = [...now, uuid];
		},
		/** The choices as the window submits them: none when it asked nothing. */
		get submitted(): { formFeatures?: ActorTransformFeatureAnswers } {
			return questions.length ? { formFeatures: $state.snapshot(chosen) } : {};
		},
	};
}

export type FeaturePicksState = ReturnType<typeof createFeaturePicksState>;
