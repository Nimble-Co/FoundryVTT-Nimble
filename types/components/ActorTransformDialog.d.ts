import type { Snippet } from 'svelte';
import type { TransformableActor } from '#types/actorTransformation.d.ts';
import type {
	ActorTransformAbilities,
	ActorTransformAbilityKind,
	ActorTransformHpChoices,
	ActorTransformKeep,
	ActorTransformKeepAtEnd,
	ActorTransformLook,
	ActorTransformNumberRow,
	ActorTransformNumberChoices,
	KeepGroup,
} from '../../src/models/activeEffect/nimbleEffectChoices.ts';

export interface ActorTransformDialogChoice {
	creature: TransformableActor;
	look: ActorTransformLook;
	numbers: ActorTransformNumberChoices;
	hp: ActorTransformHpChoices;
	keepAtEnd: ActorTransformKeepAtEnd;
	keep: ActorTransformKeep;
	abilities: ActorTransformAbilities;
}

export interface ActorTransformDialogProps {
	actor: TransformableActor;
	/** The creature that was dropped on the sheet. */
	creature?: TransformableActor;
	dialog: {
		submitActivation(choice: ActorTransformDialogChoice): void;
		close(): void;
		setPosition?(position: object): unknown;
	};
}

/** One line of Look: what it changes, and whose it is. */
export interface ActorTransformLookLine {
	part: keyof ActorTransformLook;
	label: string;
	value: string;
	options: { value: string; label: string }[];
}

/** One row of Numbers: its boxes, and the number that the actor gets. */
export interface ActorTransformNumberLine {
	row: ActorTransformNumberRow;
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
interface ActorTransformHpSwitch {
	label: string;
	hint: string;
	on: boolean;
}

/** The HP part, shown when the Form does not keep the actor's HP. */
export interface ActorTransformHpPart {
	heading: string;
	max: {
		label: string;
		value: ActorTransformHpChoices['max'];
		options: { value: string; label: string }[];
	};
	/** Only with a custom maximum. */
	custom: { label: string; formula: string; hint: string } | null;
	endAtZero: ActorTransformHpSwitch;
	/** Only available when the Form ends at 0 HP. */
	extraDamage: ActorTransformHpSwitch & { disabled: boolean };
}

/** The part "When the transformation ends": a box for each value that keeps its current value. */
export interface ActorTransformAtEnd {
	help: string;
	boxes: { value: keyof ActorTransformKeepAtEnd; label: string; kept: boolean }[];
}

/** A group of "Features, spells and items": its box, and its items when it is open. */
export interface ActorTransformKeepGroup {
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
export interface ActorTransformDialogKeep {
	help: string;
	groups: ActorTransformKeepGroup[];
}

/** The part with the creature's abilities: a box for each kind, and the action cost for a hero. */
export interface ActorTransformDialogAbilities {
	heading: string;
	/** Only in the Form tab. */
	help?: string;
	boxes: { kind: ActorTransformAbilityKind; label: string; on: boolean }[];
	/** Only on a hero. Off while the Form gives no Actions. */
	actionCost: { label: string; hint: string; value: number; disabled: boolean } | null;
}

/** A preset in the list: one that comes with the system, one that a GM saved, or Custom. */
export interface ActorTransformPreset {
	id: string;
	name: string;
	description: string;
	checked: boolean;
	/** Only a GM can delete, and only a saved preset. */
	deletable: boolean;
}

/** The short result of the settings, as the Form will have it. */
export interface ActorTransformSummary {
	heading: string;
	lines: { label: string; value: string }[];
}

export interface ActorTransformPresetsProps {
	presets: ActorTransformPreset[];
	summary: ActorTransformSummary | null;
	/** Why some settings do nothing, as with a hero as the creature. Empty when there is no reason. */
	note: string;
	onchoose(id: string): void;
	/** Only needed when a preset is deletable. */
	ondelete?(id: string): void;
}

/** The parts of the settings of a Form, shared by the Transform window and the Form tab of an effect. */
export interface ActorTransformSettingsLines {
	look: ActorTransformLookLine[];
	numbers: ActorTransformNumberLine[];
	numbersHelp: string;
	resultHeading: string;
	/** Empty when no setting is locked. */
	heroCreatureNote: string;
	hpPart: ActorTransformHpPart | null;
	atEnd: ActorTransformAtEnd;
	keep: ActorTransformDialogKeep;
	abilities: ActorTransformDialogAbilities | null;
}

/** What each part does on a change. Only the Transform window has single items in the keep groups. */
export interface ActorTransformSettingsControls {
	tick(row: ActorTransformNumberRow, box: 'keep' | 'higher', ticked: boolean): void;
	chooseMaxHp(value: ActorTransformHpChoices['max']): void;
	setFormula(formula: string): void;
	setEndAtZero(on: boolean): void;
	setExtraDamage(on: boolean): void;
	keepGroup(group: KeepGroup, kept: boolean): void;
	toggleGroup?(group: KeepGroup): void;
	keepItem?(group: KeepGroup, id: string, kept: boolean): void;
	tickAbility(kind: ActorTransformAbilityKind, on: boolean): void;
	setActionCost(cost: number): void;
	choose(part: keyof ActorTransformLook, value: string): void;
	keepAtEnd(value: keyof ActorTransformKeepAtEnd, kept: boolean): void;
}

export interface ActorTransformSettingsPartsProps {
	parts: ActorTransformSettingsLines;
	controls: ActorTransformSettingsControls;
	/** The Form tab has no actor, so it shows no result. */
	showResults?: boolean;
	/** The formula saves when the author leaves the field, not at each key. */
	saveOnChange?: boolean;
	/** Parts after the keep groups, such as Always keep and Never keep. */
	afterKeep?: Snippet;
	/** Parts after the creature's abilities, such as More abilities. */
	afterAbilities?: Snippet;
	/** False for a Form with no creature: only the keep groups and the end show. */
	hasCreature?: boolean;
}
