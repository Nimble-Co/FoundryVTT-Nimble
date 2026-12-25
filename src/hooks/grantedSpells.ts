import { isActiveGM } from '../utils/isActiveGM.js';
import { queueGrantedSpellSync } from '../utils/spell/syncGrantedSpells.js';

type Parented = { parent?: unknown } | null | undefined;

/** The actor of an item or an effect: its parent, or the parent of its item. */
export function actorOf(document: Parented): Actor | null {
	const parent = document?.parent;
	if (parent instanceof Actor) return parent;
	const grandparent = (parent as Parented)?.parent;
	return grandparent instanceof Actor ? grandparent : null;
}

/** One client syncs: the active GM, else the user who made the change. Two clients could both give a spell. */
export function syncsHere(userId: string): boolean {
	const anyGm = (game.users as unknown as { activeGM?: unknown } | undefined)?.activeGM;
	return anyGm ? isActiveGM() : userId === game.user?.id;
}

function sync(actor: Actor | null, userId: string): void {
	if (!actor || !syncsHere(userId)) return;
	void queueGrantedSpellSync(actor as never);
}

let registered = false;

/**
 * An item that comes or goes, an equip toggle, a rule edit or an Actor Transformation can start or end
 * a grant.
 */
export default function registerGrantedSpellHooks(): void {
	if (registered) return;
	registered = true;
	Hooks.on('createItem', (item, _options, userId) => sync(actorOf(item), userId));
	Hooks.on('updateItem', (item, _changed, _options, userId) => sync(actorOf(item), userId));
	Hooks.on('deleteItem', (item, _options, userId) => sync(actorOf(item), userId));
	Hooks.on('createActiveEffect', (effect, _options, userId) => sync(actorOf(effect), userId));
	Hooks.on('updateActiveEffect', (effect, _changed, _options, userId) =>
		sync(actorOf(effect), userId),
	);
	Hooks.on('deleteActiveEffect', (effect, _options, userId) => sync(actorOf(effect), userId));
	Hooks.on('updateActor', (actor, _changed, _options, userId) => sync(actor as Actor, userId));
}
