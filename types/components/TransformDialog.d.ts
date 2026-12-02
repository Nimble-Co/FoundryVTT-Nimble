import type { TransformableActor } from '#types/transformation.d.ts';
import type {
	FormHpChoices,
	FormKeepAtEnd,
	FormLook,
	FormNumberRow,
	FormNumberChoices,
} from '../../src/models/activeEffect/nimbleEffectChoices.ts';

export interface TransformChoice {
	creature: TransformableActor;
	look: FormLook;
	numbers: FormNumberChoices;
	hp: FormHpChoices;
	keepAtEnd: FormKeepAtEnd;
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

/** A switch of the HP part, with its help line. */
interface TransformHpSwitch {
	label: string;
	hint: string;
	on: boolean;
}

/** The HP part, shown when the Form does not keep the actor's HP. */
export interface TransformHpPart {
	heading: string;
	max: { label: string; value: FormHpChoices['max']; options: { value: string; label: string }[] };
	/** Only with a custom maximum. */
	custom: { label: string; formula: string; hint: string } | null;
	endAtZero: TransformHpSwitch;
	/** Only available when the Form ends at 0 HP. */
	extraDamage: TransformHpSwitch & { disabled: boolean };
}

/** The part "When the transformation ends": a box for each value that keeps its current value. */
export interface TransformAtEnd {
	help: string;
	boxes: { value: keyof FormKeepAtEnd; label: string; kept: boolean }[];
}
