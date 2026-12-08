import type { EffectNode } from './effectTree.d.ts';

/** The stored `type` of an On use step. */
export type StepType = EffectNode['type'];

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
 * The children a step holds. `outcomes`: lists under `on` by outcome (`hit`, `failedSave`, ...) and
 * `on.failedSaveBy` by degree. `lists`: lists beside `on`, with the kinds each one takes.
 */
export interface StepChildSlots {
	outcomes: true;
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
