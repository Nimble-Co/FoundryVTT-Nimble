import { SYSTEM_ID } from '#system';
import type { PartyCurrency } from '../../settings/partyInventorySetting.ts';
import type { TransferItem } from './planItemTransfer.ts';

export const PARTY_HANDOFF_FLAG = 'partyHandoffs';

/** An object or coins handed to a character nobody online can write. It lands when someone can. */
export interface PendingHandoff {
	id: string;
	toActorId: string;
	fromUserId: string;
	items: TransferItem[];
	coins: PartyCurrency;
}

interface HandoffHolder {
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

function coinBag(source: unknown): PartyCurrency {
	const raw = source && typeof source === 'object' ? (source as Record<string, unknown>) : {};
	const amount = (value: unknown) => {
		const number = Math.floor(Number(value));
		return Number.isFinite(number) && number > 0 ? number : 0;
	};
	return { gp: amount(raw.gp), sp: amount(raw.sp), cp: amount(raw.cp) };
}

function isTransferItem(value: unknown): value is TransferItem {
	if (!value || typeof value !== 'object') return false;
	const item = value as { _id?: unknown; type?: unknown };
	return typeof item._id === 'string' && item._id.length > 0 && item.type === 'object';
}

export function normalizeHandoffs(raw: unknown): PendingHandoff[] {
	if (!Array.isArray(raw)) return [];
	return raw.flatMap((entry) => {
		if (!entry || typeof entry !== 'object') return [];
		const handoff = entry as Record<string, unknown>;
		if (typeof handoff.id !== 'string' || !handoff.id) return [];
		if (typeof handoff.toActorId !== 'string' || !handoff.toActorId) return [];
		const items = Array.isArray(handoff.items) ? handoff.items.filter(isTransferItem) : [];
		const coins = coinBag(handoff.coins);
		if (!items.length && !coins.gp && !coins.sp && !coins.cp) return [];
		return [
			{
				id: handoff.id,
				toActorId: handoff.toActorId,
				fromUserId: typeof handoff.fromUserId === 'string' ? handoff.fromUserId : '',
				items,
				coins,
			},
		];
	});
}

export function readPendingHandoffs(holder: HandoffHolder | null): PendingHandoff[] {
	if (!holder?.getFlag) return [];
	return normalizeHandoffs(holder.getFlag(SYSTEM_ID, PARTY_HANDOFF_FLAG));
}

export async function writePendingHandoffs(
	holder: HandoffHolder | null,
	handoffs: PendingHandoff[],
): Promise<boolean> {
	if (!holder?.setFlag) return false;
	await holder.setFlag(SYSTEM_ID, PARTY_HANDOFF_FLAG, handoffs);
	return true;
}

interface ClaimUser {
	id?: string;
	isGM: boolean;
	active?: boolean;
}

/**
 * One client delivers each handoff, so two owners cannot both apply it. An active
 * GM goes first. Otherwise it is the connected owner with the lowest user id.
 */
export function claimantFor(
	candidates: ClaimUser[],
	ownsDestination: (user: ClaimUser) => boolean,
): string | null {
	const able = candidates.filter((user) => user.id && user.active && ownsDestination(user));
	if (!able.length) return null;
	const gm = able
		.filter((user) => user.isGM)
		.sort((a, b) => (a.id ?? '').localeCompare(b.id ?? ''));
	if (gm.length) return gm[0]?.id ?? null;
	return [...able].sort((a, b) => (a.id ?? '').localeCompare(b.id ?? ''))[0]?.id ?? null;
}
