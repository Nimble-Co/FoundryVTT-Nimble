import { isActiveGM } from '../utils/isActiveGM.js';

type Parented = { parent?: unknown } | null | undefined;

/** The actor of an item or an effect: its parent, or the parent of its item. */
export function actorOf(document: Parented): Actor | null {
	const parent = document?.parent;
	if (parent instanceof Actor) return parent;
	const grandparent = (parent as Parented)?.parent;
	return grandparent instanceof Actor ? grandparent : null;
}

/** One client syncs: the active GM, else the user who made the change. Two clients could both give an item. */
export function syncsHere(userId: string): boolean {
	const anyGm = (game.users as unknown as { activeGM?: unknown } | undefined)?.activeGM;
	return anyGm ? isActiveGM() : userId === game.user?.id;
}
