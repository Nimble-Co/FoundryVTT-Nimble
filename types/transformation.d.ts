import type { NumberedSystem } from '#utils/transformation/actorNumbers.ts';
import type { FormCreature, TransformingActor } from '#utils/transformation/startTransformation.ts';
import type { FormCreatureRef } from '../src/models/activeEffect/nimbleEffectChoices.ts';

/** An actor that can transform, or that another actor can turn into, as the Transform window shows it. */
export interface TransformableActor extends FormCreature, TransformingActor {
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
export interface FormCreatureOption extends FormCreatureRef {
	info: string;
}

/** The creature choice of one transformation effect of a use, by the id of its node. */
export interface FormQuestion {
	nodeId: string;
	options: FormCreatureOption[];
}

/** The creature that the player picked, by the id of each node. */
export type FormCreatureAnswers = Record<string, string>;
