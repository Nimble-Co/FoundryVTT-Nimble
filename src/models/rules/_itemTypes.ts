import type { SystemItemTypes } from '#documents/types.js';

/** The item types where a rule works. Null is every type. */
export type RuleItemTypes = readonly SystemItemTypes[] | null;

/** The item types that have an activation, so a creature can use them. */
export const USABLE_ITEM_TYPES: readonly SystemItemTypes[] = [
	'feature',
	'monsterFeature',
	'object',
	'spell',
];

/** The creation and level-up windows grant spells from these item types, so the runtime grant skips them. */
export const WINDOW_GRANT_ITEM_TYPES: readonly string[] = ['feature', 'background'];

/** A spell pick works here: the windows make it on a feature or background, and the unlocked tier reads it on a class or subclass. */
export const PICK_ITEM_TYPES = ['feature', 'background', 'class', 'subclass'] as const;
