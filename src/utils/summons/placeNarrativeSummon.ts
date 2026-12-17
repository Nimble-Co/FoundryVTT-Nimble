import { SYSTEM_ID } from '#system';
import pickTokenSpot from '../../canvas/pickTokenSpot.js';
import { grantCompanionControl } from '../companions/applyCompanionControl.js';
import { ACTIVE_SUMMONS_FLAG, type ActiveSummon, activeSummonsOf } from './activeSummons.js';

interface PlaceActor {
	id?: string | null;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

interface SummonableActor {
	id?: string | null;
	uuid?: string;
	delete?(): Promise<unknown>;
	getTokenDocument?(data?: Record<string, unknown>): Promise<{ toObject(): object } | null>;
	toObject?(): Record<string, unknown>;
}

/**
 * Puts an optional summon on a square the player picks.
 *
 * The cast is already in play. Gran Gran is not placed. A friend the feature says the player
 * may place gets this once, and cancelling the square leaves the cast where it was.
 */
export default async function placeNarrativeSummon(
	actor: PlaceActor,
	summonId: string,
): Promise<void> {
	const summons = activeSummonsOf(actor);
	const summon = summons.find((entry) => entry.id === summonId);
	if (!summon || summon.presence !== 'optional' || summon.tokenIds.length > 0) return;

	const scene = canvas?.scene;
	if (!scene) {
		ui.notifications?.warn('NIMBLE.summons.noScene', { localize: true });
		return;
	}

	const created = await actorFor(summon);
	if (!created?.id || !created.getTokenDocument) {
		await created?.delete?.();
		return;
	}

	const spot = await pickTokenSpot(1, 1);
	if (!spot) {
		await created.delete?.();
		return;
	}

	const token = await created.getTokenDocument({ ...spot, actorLink: true });
	if (!token) {
		await created.delete?.();
		return;
	}

	const [placed] = (await scene.createEmbeddedDocuments('Token', [token.toObject()])) as {
		id?: string;
	}[];
	if (!placed?.id) {
		await created.delete?.();
		return;
	}

	if (created.uuid) await grantCompanionControl(created.uuid, actor.id ?? '');
	const next = summons.map((entry) =>
		entry.id === summonId
			? {
					...entry,
					tokenIds: [placed.id as string],
					actorIds: [...(entry.actorIds ?? []), created.id as string],
					creatureUuid: created.uuid || entry.creatureUuid,
				}
			: entry,
	);
	await actor.setFlag?.(SYSTEM_ID, ACTIVE_SUMMONS_FLAG, next);
}

async function actorFor(summon: ActiveSummon): Promise<SummonableActor | null> {
	if (summon.creatureUuid) {
		const creature = (await fromUuid(summon.creatureUuid)) as SummonableActor | null;
		const source = creature?.toObject?.();
		if (source) {
			const data = foundry.utils.deepClone(source) as Record<string, unknown>;
			delete data._id;
			delete data.folder;
			const prototype = (data.prototypeToken ?? {}) as Record<string, unknown>;
			data.prototypeToken = { ...prototype, actorLink: true };
			return (await Actor.create(data as unknown as Actor.CreateData)) as SummonableActor | null;
		}
	}

	const feature = summon.sourceUuid
		? (fromUuidSync(summon.sourceUuid) as { name?: string | null; img?: string | null } | null)
		: null;
	const img = feature?.img || '';
	return (await Actor.create({
		name: feature?.name || summon.sourceName,
		type: 'npc',
		img,
		prototypeToken: { actorLink: true, width: 1, height: 1, texture: { src: img } },
	} as unknown as Actor.CreateData)) as SummonableActor | null;
}
