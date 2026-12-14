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
