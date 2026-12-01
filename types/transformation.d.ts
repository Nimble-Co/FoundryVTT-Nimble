import type { FormCreature, TransformingActor } from '#utils/transformation/startTransformation.ts';

/** An actor that can transform, or that another actor can turn into, as the Transform window shows it. */
export interface TransformableActor extends FormCreature, TransformingActor {
	name: string;
	img?: string;
	/** a hero */
	levels?: { character: number };
	system: {
		attributes: { sizeCategory: string };
		/** a monster */
		details?: { level?: string };
	};
}
