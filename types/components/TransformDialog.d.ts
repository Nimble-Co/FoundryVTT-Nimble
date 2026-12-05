import type { TransformableActor } from '#types/transformation.d.ts';
import type { FormLook } from '../../src/models/activeEffect/nimbleEffectChoices.ts';

export interface TransformChoice {
	creature: TransformableActor;
	look: FormLook;
}

export interface TransformDialogProps {
	actor: TransformableActor;
	/** The creature that was dropped on the sheet. */
	creature?: TransformableActor;
	dialog: {
		submitActivation(choice: TransformChoice): void;
		close(): void;
		setPosition?(position: object): unknown;
	};
}

/** One line of Look: what it changes, and whose it is. */
export interface TransformLookLine {
	part: keyof FormLook;
	label: string;
	value: string;
	options: { value: string; label: string }[];
}
