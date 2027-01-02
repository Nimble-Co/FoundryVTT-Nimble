import type { ActiveSummonLike } from './activeSummonLike.js';
import { activeSummonsOf } from './activeSummons.js';

interface SceneLike {
	id?: string | null;
	name?: string | null;
	tokens?: { get?(id: string): unknown };
}

/**
 * The casts a creature has in play, with the creature and the scene named.
 *
 * The count is the tokens that are still on their scene, not the tokens the cast started with, so
 * a summon whose creatures were killed or deleted stops claiming room under the cap on the sheet.
 */
export default function resolveActiveSummons(
	actor: Parameters<typeof activeSummonsOf>[0],
): ActiveSummonLike[] {
	const scenes = game.scenes as unknown as { get?: (id: string) => SceneLike | null } | undefined;
	const currentSceneId = canvas?.scene?.id ?? '';

	return activeSummonsOf(actor).map((summon) => {
		const scene = scenes?.get?.(summon.sceneId) ?? null;
		// A summon with no tokens of its own keeps the count it was cast with; one that placed
		// tokens is counted by the ones still standing, so dead minions stop claiming room.
		const present = summon.tokenIds.length
			? summon.tokenIds.filter((id) => scene?.tokens?.get?.(id)).length
			: summon.count;
		const creature = summon.creatureUuid
			? (fromUuidSync(summon.creatureUuid) as { name?: string | null; img?: string | null } | null)
			: null;
		const source = summon.sourceUuid
			? (fromUuidSync(summon.sourceUuid) as { name?: string | null; img?: string | null } | null)
			: null;

		return {
			id: summon.id,
			summonIdentifier: summon.summonIdentifier,
			sourceName: summon.sourceName,
			creatureName: creature?.name || source?.name || summon.sourceName,
			creatureImg: creature?.img || source?.img || '',
			presence: summon.presence ?? null,
			hasTokens: summon.tokenIds.length > 0,
			tokenIds: summon.tokenIds,
			count: present,
			pendingCount: summon.pendingPlacement?.remaining,
			placementRange: summon.pendingPlacement?.origin?.range,
			adjacentTarget: summon.pendingPlacement?.origin?.adjacentTo?.name,
			usePools: summon.usePools,
			endConditions: summon.endConditions,
			manaSpent: summon.manaSpent,
			sceneId: summon.sceneId,
			sceneName: scene?.name ?? '',
			onThisScene: summon.presence === 'anchored' || summon.sceneId === currentSceneId,
		};
	});
}
