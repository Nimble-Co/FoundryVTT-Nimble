import type { TransformableActor } from '#types/transformation.d.ts';
import type {
	FormLook,
	FormNumberRow,
	FormNumberChoices,
} from '../../src/models/activeEffect/nimbleEffectChoices.ts';

export interface TransformChoice {
	creature: TransformableActor;
	look: FormLook;
	numbers: FormNumberChoices;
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

/** One row of Numbers: its boxes, and the number that the actor gets. */
export interface TransformNumberLine {
	row: FormNumberRow;
	label: string;
	keep: boolean;
	/** Only saves and speeds have Use higher. */
	higher?: boolean;
	/** A hero as the creature gives no armor, saves or resistances, so these rows stay Keep. */
	locked: boolean;
	/** Empty until there is a creature. */
	result: string;
}
