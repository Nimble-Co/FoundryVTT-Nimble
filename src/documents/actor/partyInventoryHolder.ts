import { SYSTEM_ID } from '#system';
import localize from '#utils/localize.ts';
import { PARTY_INVENTORY_TYPE } from '#utils/partyInventory/partyInventoryType.ts';
import type { TransferItem } from '#utils/partyInventory/planItemTransfer.ts';
import {
	emptyPartyInventory,
	normalizePartyInventory,
	PARTY_INVENTORY_FLAG,
	PARTY_INVENTORY_HOLDER_FLAG,
	PARTY_INVENTORY_HOOK,
	type PartyInventory,
} from '../../settings/partyInventorySetting.ts';

const PARTY_INVENTORY_NAME_KEY = 'NIMBLE.actorSheet.hero.inventory.party';

interface PartyOwnership {
	default: number;
}

interface PartyHolder {
	name?: string | null;
	type?: string;
	ownership?: object;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
	testUserPermission?(user: unknown, permission: string | number): boolean;
	update?(data: object): Promise<unknown>;
	delete?(): Promise<unknown>;
	sheet?: { render(force?: boolean): unknown } | null;
}

/** The name stored on the party inventory actor, in the language of this client. */
export function partyInventoryStoredName(): string {
	return localize(PARTY_INVENTORY_NAME_KEY);
}

function partyHolders(): PartyHolder[] {
	const actors = game.actors as Iterable<PartyHolder> | undefined;
	return actors ? [...actors] : [];
}

function isPartyInventoryHolder(actor: PartyHolder): boolean {
	return actor.getFlag?.(SYSTEM_ID, PARTY_INVENTORY_HOLDER_FLAG) === true;
}

/** The party inventory actor every player can edit. Absent until a GM has opened the world once. */
export function findPartyInventoryHolder(): PartyHolder | null {
	return partyHolders().find(isPartyInventoryHolder) ?? null;
}

interface ActorDirectoryCollection {
	_getVisibleTreeContents(): PartyHolder[];
	initializeTree(): void;
}

/** The holder is an actor every player owns, so Foundry would list it. Leave it out of the Actors sidebar. */
export function hidePartyInventoryHolder(): void {
	const actors = game.actors as unknown as ActorDirectoryCollection | undefined;
	if (!actors?._getVisibleTreeContents) return;
	const listVisibleActors = actors._getVisibleTreeContents.bind(actors);
	actors._getVisibleTreeContents = () =>
		listVisibleActors().filter((actor) => !isPartyInventoryHolder(actor));
	actors.initializeTree();
}

/** Opens the party inventory sheet. Absent until a GM has opened the world once. */
export function openPartyInventory(): boolean {
	const holder = findPartyInventoryHolder();
	if (!holder?.sheet) return false;
	holder.sheet.render(true);
	return true;
}

export function canWritePartyInventory(user: { isGM?: boolean } | null | undefined): boolean {
	const holder = findPartyInventoryHolder();
	if (!holder || !user) return false;
	if (user.isGM) return true;
	return Boolean(holder.testUserPermission?.(user, ownerLevel()));
}

/** The shared list. Empty until a GM has opened the world once. */
export function readPartyInventory(): PartyInventory {
	const holder = findPartyInventoryHolder();
	if (!holder?.getFlag) return emptyPartyInventory();
	return normalizePartyInventory(holder.getFlag(SYSTEM_ID, PARTY_INVENTORY_FLAG));
}

/** Saves the shared list. Does nothing when the holder actor does not exist yet. */
export async function writePartyInventory(inventory: PartyInventory): Promise<boolean> {
	const holder = findPartyInventoryHolder();
	if (!holder?.setFlag) return false;
	await holder.setFlag(SYSTEM_ID, PARTY_INVENTORY_FLAG, inventory);
	// @ts-expect-error Custom hook
	Hooks.callAll(PARTY_INVENTORY_HOOK);
	return true;
}

/** Sets the count of one stored object. A container has no count. */
export async function setPartyItemQuantity(itemId: string, value: number): Promise<void> {
	const quantity = Math.floor(Number(value));
	if (!Number.isFinite(quantity) || quantity < 0) return;
	const inventory = readPartyInventory();
	let changed = false;
	inventory.items = inventory.items.map((item) => {
		if (item._id !== itemId) return item;
		const container = item.system?.container as { enabled?: boolean } | undefined;
		if (container?.enabled === true) return item;
		changed = true;
		const next: TransferItem = { ...item, system: { ...item.system, quantity } };
		return next;
	});
	if (changed) await writePartyInventory(inventory);
}

export function watchPartyInventoryHolder(): void {
	Hooks.on('updateActor', (actor: PartyHolder) => {
		if (actor.getFlag?.(SYSTEM_ID, PARTY_INVENTORY_HOLDER_FLAG) !== true) return;
		// @ts-expect-error Custom hook
		Hooks.callAll(PARTY_INVENTORY_HOOK);
	});
}

function ownerLevel(): number {
	return (
		(globalThis as { CONST?: { DOCUMENT_OWNERSHIP_LEVELS?: { OWNER?: number } } }).CONST
			?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3
	);
}

/** A new party inventory actor: empty, owned by every player, hidden from the sidebar. */
export function partyInventoryActorData(ownership: PartyOwnership) {
	return {
		name: partyInventoryStoredName(),
		type: PARTY_INVENTORY_TYPE,
		ownership,
		flags: {
			[SYSTEM_ID]: {
				[PARTY_INVENTORY_HOLDER_FLAG]: true,
				[PARTY_INVENTORY_FLAG]: emptyPartyInventory(),
			},
		},
	};
}

/**
 * The party name for a holder that is already a party inventory.
 * Null when it already has that name, so a ready hook does not write every time.
 */
export function partyInventoryIdentity(
	holder: Pick<PartyHolder, 'type' | 'name'> | null,
): { name: string } | null {
	if (holder?.type !== PARTY_INVENTORY_TYPE) return null;
	const name = partyInventoryStoredName();
	if (holder.name === name) return null;
	return { name };
}

/** Creates the party inventory actor when none exists. A GM has to open the world once. */
export async function ensurePartyInventoryHolder(): Promise<void> {
	if (game.user?.isGM !== true) return;
	const holder = findPartyInventoryHolder();
	if (!holder) {
		await Actor.create(
			partyInventoryActorData({ default: ownerLevel() }) as unknown as Actor.CreateData,
		);
		return;
	}
	const identity = partyInventoryIdentity(holder);
	if (identity) await holder.update?.(identity);
}
