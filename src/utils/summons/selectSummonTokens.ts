import { activeSummonsOf } from './activeSummons.js';

/** Selects a cast's creatures on the canvas, so a player can drive all of them at once. */
export default function selectSummonTokens(
	actor: Parameters<typeof activeSummonsOf>[0],
	summonId: string,
): void {
	const summon = activeSummonsOf(actor).find((entry) => entry.id === summonId);
	if (!summon || summon.sceneId !== canvas?.scene?.id) return;

	canvas.tokens?.releaseAll();
	for (const tokenId of summon.tokenIds) {
		const placeable = canvas.tokens?.get(tokenId);
		placeable?.control({ releaseOthers: false });
	}
}
