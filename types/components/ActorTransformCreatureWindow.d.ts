import type {
	ActorTransformAnswers,
	ActorTransformQuestion,
} from '#types/actorTransformation.d.ts';

export interface ActorTransformCreatureWindowProps {
	dialog: { submitActivation(answers: ActorTransformAnswers): void; close(): void };
	title: string;
	questions: ActorTransformQuestion[];
}
