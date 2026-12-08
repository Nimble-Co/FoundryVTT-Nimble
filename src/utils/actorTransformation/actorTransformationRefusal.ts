import { PARTY_INVENTORY_TYPE } from '../partyInventory/partyInventoryType.js';
import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';

/** Why an actor cannot turn into a creature. Each one is a key of `NIMBLE.transformation.refusals`. */
export type ActorTransformationRefusal =
	| 'notACreature'
	| 'alreadyTransformed'
	| 'noEndTransformation'
	| 'creatureNotFound'
	| 'noCreatureToChoose'
	| 'noCreatureChosen'
	| 'notStarted';

interface CreatureType {
	type: string;
}

/** The Party Inventory is an actor, but it is not a creature. */
export function isCreature({ type }: CreatureType): boolean {
	return type !== PARTY_INVENTORY_TYPE;
}

/**
 * Why `actor` cannot transform now, or cannot turn into `creature` when there already is one. A
 * creature that cannot be found is null. With `change`, the actor uses its own new Form, which ends
 * the current one when that has End transformation. Gives null when the actor can transform.
 * Changes nothing.
 */
export function actorTransformationRefusal(
	actor: CreatureType & ActorTransformHolder,
	creature?: CreatureType | null,
	{ change = false } = {},
): ActorTransformationRefusal | null {
	if (!isCreature(actor) || (creature && !isCreature(creature))) return 'notACreature';
	const form = currentActorTransform(actor);
	if (form && !change) return 'alreadyTransformed';
	if (form && !form.endable) return 'noEndTransformation';
	return creature === null ? 'creatureNotFound' : null;
}
