import { activeSummonsOf } from './activeSummons.js';

/** Selects a cast's creatures on the canvas, so a player can drive all of them at once. */
export default function selectSummonTokens(
	actor: Parameters<typeof activeSummonsOf>[0],
	summonId: string | readonly string[],
): void {
	const ids = new Set(typeof summonId === 'string' ? [summonId] : summonId);
	const tokens = activeSummonsOf(actor)
		.filter((entry) => ids.has(entry.id) && entry.sceneId === canvas?.scene?.id)
		.flatMap((entry) => entry.tokenIds);
	if (!tokens.length) return;

	canvas.tokens?.releaseAll();
	for (const tokenId of tokens) {
		const placeable = canvas.tokens?.get(tokenId);
		placeable?.control({ releaseOthers: false });
	}
}
