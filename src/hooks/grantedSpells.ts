import { queueGrantedSpellSync } from '../utils/spell/syncGrantedSpells.js';

type Parented = { parent?: unknown } | null | undefined;

/** The actor of an item or an effect: its parent, or the parent of its item. */
function actorOf(document: Parented): Actor | null {
	const parent = document?.parent;
	if (parent instanceof Actor) return parent;
	const grandparent = (parent as Parented)?.parent;
	return grandparent instanceof Actor ? grandparent : null;
}

let registered = false;

/**
 * An item that comes or goes, an equip toggle, a rule edit or an Actor Transformation can start or end
 * a grant. Runs on the client of the user who made the change.
 */
export default function registerGrantedSpellHooks(): void {
	if (registered) return;
	registered = true;
	const sync = (actor: Actor | null, userId: string) => {
		if (!actor || userId !== game.user?.id) return;
		void queueGrantedSpellSync(actor as never);
	};
	for (const type of ['Item', 'ActiveEffect'] as const) {
		for (const action of ['create', 'update', 'delete'] as const) {
			Hooks.on(
				`${action}${type}` as never,
				((document: Parented, ...args: unknown[]) =>
					sync(actorOf(document), args.at(-1) as string)) as never,
			);
		}
	}
	Hooks.on('updateActor', (actor, _changed, _options, userId) => sync(actor as Actor, userId));
}
