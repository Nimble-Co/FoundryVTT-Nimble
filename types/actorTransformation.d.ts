import type { NumberedSystem } from '#utils/actorTransformation/actorNumbers.ts';
import type {
	ActorTransformCreature,
	TransformingActor,
} from '#utils/actorTransformation/startActorTransformation.ts';
import type {
	ActorTransformCreatureRef,
	ActorTransformItemRef,
} from '../src/models/activeEffect/nimbleEffectChoices.ts';

/** An actor that can transform, or that another actor can turn into, as the Transform window shows it. */
export interface TransformableActor extends ActorTransformCreature, TransformingActor {
	name: string;
	img?: string;
	/** a hero */
	levels?: { character: number };
	system: NumberedSystem & {
		attributes: { sizeCategory: string; hp?: { value: number; max: number } };
		/** a monster */
		details?: { level?: string };
	};
}

/** A creature that the player can pick for a Form, with its level and size. */
export interface ActorTransformCreatureOption extends ActorTransformCreatureRef {
	info: string;
}

/** A feature that the player can choose for a Form, with the plain text of its description. */
export interface ActorTransformFeatureOption extends ActorTransformItemRef {
	text: string;
}

/** The features to choose of a Form: up to `max` of `options`, under `heading`. */
export interface ActorTransformFeatureQuestion {
	heading: string;
	max: number;
	options: ActorTransformFeatureOption[];
}

/**
 * The choices of one transformation effect of a use, by the id of its node: its creature, and the
 * features to choose when it has them.
 */
export interface ActorTransformQuestion {
	nodeId: string;
	options: ActorTransformCreatureOption[];
	features?: ActorTransformFeatureQuestion;
}

/** The creature that the player picked, by the id of each node. */
export type ActorTransformCreatureAnswers = Record<string, string>;

/** The uuids of the features that the player chose, by the id of each node. */
export type ActorTransformFeatureAnswers = Record<string, string[]>;

/** What a window answers to the questions of a use. */
export interface ActorTransformAnswers {
	formCreatures?: ActorTransformCreatureAnswers;
	formFeatures?: ActorTransformFeatureAnswers;
}
