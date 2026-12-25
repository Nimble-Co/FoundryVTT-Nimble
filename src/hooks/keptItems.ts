import { queueKeptItemSync } from '../utils/keptItems/syncKeptItems.js';
import { actorOf, syncsHere } from './grantedSpells.js';

function sync(actor: Actor | null, userId: string): void {
	if (!actor || !syncsHere(userId)) return;
	void queueKeptItemSync(actor as never);
}

let registered = false;

/**
 * An item that comes or goes, an equip toggle, a rule edit, an effect or an actor change can start or
 * end a Keep Item grant, because each can change the tags its predicate reads.
 */
export default function registerKeptItemHooks(): void {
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
