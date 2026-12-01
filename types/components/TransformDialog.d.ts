import type { FormCreature, TransformingActor } from '#utils/transformation/startTransformation.ts';
import type { FormLook } from '../../src/models/activeEffect/nimbleEffectChoices.ts';

/** An actor that the Transform window shows. */
export interface TransformWindowCreature extends FormCreature, TransformingActor {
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

export interface TransformChoice {
	creature: TransformWindowCreature;
	look: FormLook;
}

export interface TransformDialogProps {
	actor: TransformWindowCreature;
	/** The creature that was dropped on the sheet. */
	creature?: TransformWindowCreature;
	dialog: { submitActivation(choice: TransformChoice): void; close(): void };
}

/** One line of Look: what it changes, and whose it is. */
export interface TransformLookLine {
	part: keyof FormLook;
	label: string;
	value: string;
	options: { value: string; label: string }[];
}
