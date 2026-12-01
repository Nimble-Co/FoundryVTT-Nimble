import { currentForm, type FormHolder } from './currentForm.js';

/** Why an actor cannot turn into a creature. Each one is a key of `NIMBLE.transformation.refusals`. */
export type TransformationRefusal = 'notACreature' | 'alreadyTransformed';

interface CreatureType {
	type: string;
}

/** The Party Inventory is an actor, but it is not a creature. */
export function isCreature({ type }: CreatureType): boolean {
	return type !== 'partyInventory';
}

/** Why `actor` cannot turn into `creature` now, or null when it can. Changes nothing. */
export function transformationRefusal(
	actor: CreatureType & FormHolder,
	creature: CreatureType,
): TransformationRefusal | null {
	if (!isCreature(actor) || !isCreature(creature)) return 'notACreature';
	if (currentForm(actor)) return 'alreadyTransformed';
	return null;
}
