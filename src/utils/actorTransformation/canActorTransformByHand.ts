import { isCreature } from './actorTransformationRefusal.js';

interface OwnedActor {
	type: string;
	isOwner: boolean;
	pack?: string | null;
}

/**
 * Whether this user can transform the actor by hand and end it. An owner can, with no setting, but
 * not in a compendium.
 */
export function canActorTransformByHand(actor: OwnedActor): boolean {
	return actor.isOwner && !actor.pack && isCreature(actor);
}
