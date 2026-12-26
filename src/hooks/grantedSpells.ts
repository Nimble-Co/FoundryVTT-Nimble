import { queueGrantedSpellSync } from '../utils/spell/syncGrantedSpells.js';
import { actorOf, syncsHere } from './grantSync.js';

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
