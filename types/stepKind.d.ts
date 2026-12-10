import type { Component } from 'svelte';
import type { DamageNode, DamageOutcomeNode, EffectNode } from './effectTree.d.ts';

/** The stored `type` of an On use step. */
export type StepType = EffectNode['type'];

/** The card or editor component of a step kind. Each kind's component takes its own props. */
export type StepComponent = Component<any>;

/** The step of one kind. */
export type StepOf<T extends StepType> = Extract<EffectNode, { type: T }>;

/** Where the add menu of the On use tab offers a step: at the root, or under a step of this kind. */
export type StepPlace = 'root' | 'damage' | 'savingThrow';

/** The section of the item card a step shows in. */
export type StepCardGroup =
	| 'notes'
	| 'damage'
	| 'healing'
	| 'effectRows'
	| 'move'
	| 'pool'
	| 'useItem'
	| 'save';

/**
 * The children a step holds: lists under `on` by outcome (`hit`, `failedSave`, ...) and
 * `on.failedSaveBy` by degree. `lists`: lists beside `on`, with the kinds each one takes.
 */
export interface StepChildSlots {
	lists?: Readonly<Record<string, readonly StepType[]>>;
}

/** The facts of a step kind that need no document, card or view. */
export interface StepShape<N extends EffectNode = EffectNode> {
	type: N['type'];
	/** The name of the kind in the add menu of the On use tab. */
	label(): string;
	/** A new step with its defaults, placed under `parentNode` at `context`. */
	create(parentNode: string | null, context: string | null): N;
	/** Where the add menu offers the kind. */
	addTo: readonly StepPlace[];
	children?: StepChildSlots;
	/** The card section of the step. Null: the card does not show it. */
	cardGroup(node: N): StepCardGroup | null;
	/** The step has a button that the reader clicks; the use does not apply it by itself. */
	clickedOnCard(node: N): boolean;
	/** The step goes to the creature that made the use, not to the targets. */
	forUser(node: N): boolean;
	/** A free use of the item needs its card for this step: a button, a text or a move. */
	needsTheCard(node: N): boolean;
}

/** A use card as the actions of a step read and change it. */
export interface StepCard {
	id?: string | null;
	flags?: Record<string, unknown>;
	system?: unknown;
	author?: { id?: string | null } | null;
	update(data: Record<string, unknown>): Promise<unknown>;
	applyHealing?(value: number, type?: string, effectId?: string, recipient?: 'self'): Promise<void>;
	undoHealing?(effectId: string): Promise<void>;
}

/** One chip of an Inline Use: the damage of the card as one chip, or one other step. */
export type UseChip =
	| { kind: 'damage'; nodes: Array<DamageNode | DamageOutcomeNode> }
	| { kind: 'step'; node: EffectNode };

/** The item that the add menu of the On use tab adds a step to. */
export interface StepItem {
	name: string | null;
	img: string | null;
	createEmbeddedDocuments(type: 'ActiveEffect', data: object[]): Promise<unknown>;
}

/** A step for the user that applies by itself when the item is used. */
export interface StepOnUse<N extends EffectNode> {
	applies(node: N): boolean;
	/** Applies the step, unless the card shows that it already did. */
	apply(card: StepCard, node: N): Promise<void>;
}

/** What a step kind does with documents and cards. Each part is optional. */
export interface StepActions<N extends EffectNode = EffectNode> {
	/** The use card records that the step was used. Absent: never. */
	used?(card: StepCard, node: N): boolean;
	/** Runs a click of the step's button on the card. `undo` takes the click back. */
	run?(card: StepCard, node: N, undo: boolean): Promise<void>;
	onUse?: StepOnUse<N>;
	/** The short word of the step's chip in an Inline Use. Absent: no word. */
	chipName?(node: N, card: unknown, chip: UseChip): string;
	/** What adding the step from the add menu also does to the item. */
	onAdd?(node: N, item: StepItem): Promise<void>;
}
