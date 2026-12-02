import type { TransformableActor } from '#types/transformation.d.ts';
import type {
	FormAbilities,
	FormAbilityKind,
	FormHpChoices,
	FormKeep,
	FormKeepAtEnd,
	FormLook,
	FormNumberRow,
	FormNumberChoices,
	KeepGroup,
} from '../../src/models/activeEffect/nimbleEffectChoices.ts';

export interface TransformChoice {
	creature: TransformableActor;
	look: FormLook;
	numbers: FormNumberChoices;
	hp: FormHpChoices;
	keepAtEnd: FormKeepAtEnd;
	keep: FormKeep;
	abilities: FormAbilities;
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

/** A group of "Features, spells and items": its box, and its items when it is open. */
export interface TransformKeepGroup {
	group: KeepGroup;
	label: string;
	/** Null for Unarmed Strike, which is not an item. */
	count: number | null;
	kept: boolean;
	/** Some of its items are kept and some are not. */
	mixed: boolean;
	open: boolean;
	items: { id: string; name: string; kept: boolean }[];
}

/** The part "Features, spells and items". */
export interface TransformKeep {
	help: string;
	groups: TransformKeepGroup[];
}

/** The part with the creature's abilities: a box for each kind, and the action cost for a hero. */
export interface TransformAbilities {
	heading: string;
	boxes: { kind: FormAbilityKind; label: string; on: boolean }[];
	/** Only on a hero. Off while the Form gives no Actions. */
	actionCost: { label: string; hint: string; value: number; disabled: boolean } | null;
}

/** A preset in the list: one that comes with the system, one that a GM saved, or Custom. */
export interface TransformPreset {
	id: string;
	name: string;
	description: string;
	checked: boolean;
	/** Only a GM can delete, and only a saved preset. */
	deletable: boolean;
}

/** The short result of the settings, as the Form will have it. */
export interface TransformSummary {
	heading: string;
	lines: { label: string; value: string }[];
}

export interface TransformPresetsProps {
	presets: TransformPreset[];
	summary: TransformSummary | null;
	/** Why some settings do nothing, as with a hero as the creature. Empty when there is no reason. */
	note: string;
	onchoose(id: string): void;
	ondelete(id: string): void;
}
