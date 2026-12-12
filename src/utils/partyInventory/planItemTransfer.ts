/**
 * Plans a move of one object between two inventories. The caller applies the plan.
 * Nothing here reads Foundry: the same rules cover a character and the party inventory.
 */

import { SYSTEM_ID } from '#system';
import { shownItemName } from '#utils/documents/shownItemName.js';
import { mergesByName, quantityOf } from '../../models/item/objectQuantity.ts';
import {
	ACTOR_TRANSFORM_PART_FLAG,
	actorTransformIdOf,
} from '../actorTransformation/actorTransformPart.ts';

/** A plain item, as `toObject()` stores it or as the party inventory holds it. */
export interface TransferItem {
	_id: string;
	name?: string;
	type?: string;
	img?: string;
	system?: Record<string, unknown>;
	flags?: Record<string, Record<string, unknown> | undefined>;
	[key: string]: unknown;
}

export interface ItemTransferPlan {
	/** documents to delete from the source; empty when a stack is only reduced */
	removeIds: string[];
	/** the stack that stays, with what remains; null when the source document leaves */
	sourceQuantity: { id: string; quantity: number } | null;
	/** documents to create at the destination; empty when they join a stack already there */
	add: TransferItem[];
	/** quantity to add onto a loose stack of the same name; null when creating */
	merge: { id: string; add: number } | null;
	name: string;
	moved: number;
}

function systemOf(item: TransferItem): Record<string, unknown> {
	return item.system ?? {};
}

function isContainer(item: TransferItem): boolean {
	const container = systemOf(item).container as { enabled?: boolean } | undefined;
	return container?.enabled === true;
}

function containerIdOf(item: TransferItem): string {
	return String(systemOf(item).containerId ?? '');
}

function rulesTurnedOff(rules: unknown[]): unknown[] {
	return rules.map((rule) =>
		rule && typeof rule === 'object' ? { ...rule, disabled: true } : rule,
	);
}

function prepared(
	item: TransferItem,
	change: { id: string; containerId: string; quantity?: number },
): TransferItem {
	const copy = structuredClone(item);
	copy._id = change.id;
	const wasEquipped = systemOf(copy).equipped === true;
	const system = { ...systemOf(copy) };
	if (wasEquipped && Array.isArray(system.rules)) system.rules = rulesTurnedOff(system.rules);
	system.equipped = false;
	system.containerId = change.containerId;
	if (change.quantity !== undefined) system.quantity = change.quantity;
	copy.system = system;
	// A moved part of a Form is a normal item that stays with its new owner.
	const own = copy.flags?.[SYSTEM_ID];
	if (own) delete own[ACTOR_TRANSFORM_PART_FLAG];
	return copy;
}

/** Keeps `preferred` when the destination does not already use it. */
function claimId(reserved: Set<string>, preferred: string | null, newId: () => string): string {
	if (preferred && !reserved.has(preferred)) {
		reserved.add(preferred);
		return preferred;
	}
	let id = newId();
	while (reserved.has(id)) id = newId();
	reserved.add(id);
	return id;
}

/**
 * What has to change so `request.quantity` of `request.itemId` leaves `sourceItems`
 * and arrives loose on `destinationItems`. A container moves whole, with its contents.
 * Any other object with a count above one can move part of that count.
 * A shorter count stays behind as the same document. Returns null when
 * the item is missing, is not an object, the count is below 1, or the object
 * stores a quantity of 0.
 */
export function planItemTransfer(
	sourceItems: readonly TransferItem[],
	destinationItems: readonly TransferItem[],
	request: { itemId: string; quantity: number },
	newId: () => string,
): ItemTransferPlan | null {
	const root = sourceItems.find((item) => item._id === request.itemId);
	if (!root || root.type !== 'object') return null;

	const asked = Math.floor(Number(request.quantity));
	if (!Number.isFinite(asked) || asked < 1) return null;

	const container = isContainer(root);
	const children = container
		? sourceItems.filter((item) => item._id !== root._id && containerIdOf(item) === root._id)
		: [];
	const have = quantityOf(systemOf(root).quantity);
	if (have < 1) return null;
	const split = !container && asked < have;
	const moved = split ? asked : have;
	const folds =
		!container &&
		mergesByName(systemOf(root).objectSizeType) &&
		destinationItems.find(
			(item) =>
				item.type === 'object' &&
				!actorTransformIdOf(item) &&
				!isContainer(item) &&
				item.name === root.name &&
				mergesByName(systemOf(item).objectSizeType) &&
				containerIdOf(item) === '',
		);

	const reserved = new Set(destinationItems.map((item) => item._id));
	const rootId = folds ? root._id : claimId(reserved, split ? null : root._id, newId);
	const addedRoot = prepared(root, { id: rootId, containerId: '', quantity: moved });
	const addedChildren = children.map((child) =>
		prepared(child, {
			id: claimId(reserved, child._id, newId),
			containerId: rootId,
		}),
	);

	return {
		removeIds: split ? [] : [root._id, ...children.map((child) => child._id)],
		sourceQuantity: split ? { id: root._id, quantity: have - moved } : null,
		add: folds ? [] : [addedRoot, ...addedChildren],
		merge: folds ? { id: folds._id, add: moved } : null,
		name: shownItemName(root),
		moved,
	};
}

/**
 * A player moves objects off a character they own, to the party inventory or to
 * any character. Any player may give an object out of the party inventory.
 * A GM can move either side.
 */
export function mayTransferItem(input: {
	isGM: boolean;
	source: 'actor' | 'party';
	destination: 'actor' | 'party';
	ownsSource: boolean;
}): boolean {
	if (input.isGM) return true;
	if (input.source === 'party' && input.destination === 'party') return false;
	if (input.source === 'actor') return input.ownsSource;
	return true;
}
