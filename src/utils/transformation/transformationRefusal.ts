import { PARTY_INVENTORY_TYPE } from '../partyInventory/partyInventoryType.js';
import { currentForm, type FormHolder } from './currentForm.js';

/** Why an actor cannot turn into a creature. Each one is a key of `NIMBLE.transformation.refusals`. */
export type TransformationRefusal =
	| 'notACreature'
	| 'alreadyTransformed'
	| 'creatureNotFound'
	| 'noCreatureToChoose'
	| 'noCreatureChosen';

interface CreatureType {
	type: string;
}

/** The Party Inventory is an actor, but it is not a creature. */
export function isCreature({ type }: CreatureType): boolean {
	return type !== PARTY_INVENTORY_TYPE;
}

/**
 * Why `actor` cannot transform now, or cannot turn into `creature` when there already is one. A
 * creature that cannot be found is null. Gives null when the actor can transform. Changes nothing.
 */
export function transformationRefusal(
	actor: CreatureType & FormHolder,
	creature?: CreatureType | null,
): TransformationRefusal | null {
	if (!isCreature(actor) || (creature && !isCreature(creature))) return 'notACreature';
	if (currentForm(actor)) return 'alreadyTransformed';
	return creature === null ? 'creatureNotFound' : null;
}
