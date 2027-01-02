import { rulesOfType } from '#utils/actor/actorRules.js';
import { nearbyAbilityOf } from '#utils/companions/collectNearbyOffers.js';
import { userItemDescription } from '#utils/documents/userItemDescription.js';
import type { ActiveSummonLike } from './activeSummonLike.js';
import { activeSummonsOf } from './activeSummons.js';

interface SceneLike {
	id?: string | null;
	name?: string | null;
	tokens?: { get?(id: string): TokenDocument | undefined };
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
		let present = summon.tokenIds.length ? 0 : summon.count;
		const nearbyAbilities: NonNullable<ActiveSummonLike['nearbyAbilities']> = [];
		for (const id of summon.tokenIds) {
			const token = scene?.tokens?.get?.(id);
			if (!token) continue;
			present++;
			if (summon.sceneId !== currentSceneId || (token.hidden && !game.user?.isGM)) continue;
			for (const rule of rulesOfType(token.actor as never, 'offerToNearby')) {
				const ability = nearbyAbilityOf(token, rule);
				if (
					!ability ||
					!rule.item ||
					nearbyAbilities.some((entry) => entry.offerId === ability.offerId)
				)
					continue;
				nearbyAbilities.push({ ...ability, description: userItemDescription(rule.item) });
			}
		}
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
			nearbyAbilities,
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
