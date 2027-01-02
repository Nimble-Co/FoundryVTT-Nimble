import { SYSTEM_ID } from '#system';
import { isActiveGM } from '#utils/isActiveGM.ts';
import type { CompanionKind } from '../../models/actor/CompanionDataModel.js';
import {
	type ControlUser,
	controlForKind,
	controllersOf,
	controlPatch,
	GRANTED_CONTROL_FLAG,
} from './companionControl.js';

const SOCKET_NAME = `system.${SYSTEM_ID}`;
const REQUEST_TYPE = 'companionControl';

interface ControlActor {
	id?: string | null;
	uuid?: string;
	type?: string;
	ownership?: Record<string, number>;
	system?: Record<string, any>;
	getFlag?(scope: string, key: string): unknown;
	update?(data: Record<string, unknown>): Promise<unknown>;
	testUserPermission?(user: object, level: number): boolean;
}

interface ControlMessage {
	type: typeof REQUEST_TYPE;
	op: 'grant' | 'revoke';
	companionUuid: string;
	summonerId: string;
}

function ownerLevel(): number {
	return (
		(globalThis as { CONST?: { DOCUMENT_OWNERSHIP_LEVELS?: { OWNER?: number } } }).CONST
			?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3
	);
}

function getSocket():
	| {
			on?: (event: string, listener: (payload: unknown) => void) => void;
			emit?: (event: string, payload: unknown) => void;
	  }
	| undefined {
	return game.socket as ReturnType<typeof getSocket>;
}

function grantedBefore(companion: ControlActor): string[] {
	const stored = companion.getFlag?.(SYSTEM_ID, GRANTED_CONTROL_FLAG);
	if (!Array.isArray(stored)) return [];
	return stored.filter((id): id is string => typeof id === 'string');
}

/** Every player, with what they already own, so the control setting can pick out the right ones. */
function controlUsers(summoner: ControlActor | null): ControlUser[] {
	const level = ownerLevel();
	const actors = [...((game.actors as Iterable<ControlActor> | undefined) ?? [])];
	const owns = (actor: ControlActor | null, user: object) =>
		Boolean(actor?.testUserPermission?.(user, level));

	return [...((game.users as Iterable<ControlUser & object> | undefined) ?? [])].map((user) => ({
		id: (user as { id?: string }).id ?? '',
		isGM: (user as { isGM?: boolean }).isGM === true,
		ownsSummoner: owns(summoner, user),
		ownsACharacter: actors.some((actor) => actor.type === 'character' && owns(actor, user)),
	}));
}

/**
 * Puts the companion in the hands its kind says, as the GM.
 *
 * `wanted` empty revokes: the flag remembers only what this system granted, so taking control back
 * never removes a permission the GM set by hand.
 */
async function writeControl(companion: ControlActor, wanted: string[]): Promise<void> {
	const patch = controlPatch(
		companion.ownership ?? {},
		grantedBefore(companion),
		wanted,
		ownerLevel(),
	);
	if (!patch) return;

	await companion.update?.({
		ownership: patch.ownership,
		[`flags.${SYSTEM_ID}.${GRANTED_CONTROL_FLAG}`]: patch.granted,
	});
}

async function applyHere(
	companionUuid: string,
	summonerId: string,
	revoke: boolean,
): Promise<void> {
	const companion = (await fromUuid(companionUuid)) as ControlActor | null;
	if (!companion) return;

	if (revoke) {
		await writeControl(companion, []);
		return;
	}

	const summoner = (game.actors as unknown as { get?: (id: string) => ControlActor | null }).get?.(
		summonerId,
	);
	const kind = (companion.system?.details?.kind ?? null) as CompanionKind | null;
	await writeControl(
		companion,
		controllersOf(controlForKind(kind), controlUsers(summoner ?? null)),
	);
}

function request(op: ControlMessage['op'], companionUuid: string, summonerId: string): void {
	getSocket()?.emit?.(SOCKET_NAME, {
		type: REQUEST_TYPE,
		op,
		companionUuid,
		summonerId,
	} satisfies ControlMessage);
}

/** Hands the companion to whoever its kind says drives it. A player asks the GM to do it. */
export async function grantCompanionControl(
	companionUuid: string,
	summonerId: string,
): Promise<void> {
	if (game.user?.isGM === true) {
		await applyHere(companionUuid, summonerId, false);
		return;
	}
	request('grant', companionUuid, summonerId);
}

/** Takes back only the control this system gave. */
export async function revokeCompanionControl(companionUuid: string): Promise<void> {
	if (game.user?.isGM === true) {
		await applyHere(companionUuid, '', true);
		return;
	}
	request('revoke', companionUuid, '');
}

let listening = false;

export function registerCompanionControlSocketListener(): void {
	if (listening) return;
	listening = true;
	getSocket()?.on?.(SOCKET_NAME, (payload) => {
		if (!payload || typeof payload !== 'object') return;
		const message = payload as ControlMessage;
		if (message.type !== REQUEST_TYPE || !message.companionUuid) return;
		if (!isActiveGM()) return;
		void applyHere(message.companionUuid, message.summonerId, message.op === 'revoke');
	});
}
