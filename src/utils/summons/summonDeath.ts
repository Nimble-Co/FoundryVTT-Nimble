import { keyedQueue } from '#utils/keyedQueue.js';
import { activeSummonsOf } from './activeSummons.js';
import { grantTokenSummons } from './grantTokenSummons.js';
import { endSummon } from './summonCreature.js';

const deaths = keyedQueue();

/** Only generated actors belong to a cast. A defeat and a fall to zero can report the same death. */
export default async function summonDeath(actorId: string): Promise<void> {
	for (const owner of game.actors?.contents ?? []) {
		const found = activeSummonsOf(owner).find((entry) => entry.actorIds?.includes(actorId));
		if (!found) continue;
		await deaths.run(owner.uuid, async () => {
			const cast = activeSummonsOf(owner).find((entry) => entry.id === found.id);
			if (!cast?.actorIds?.includes(actorId)) return;
			const token = game.scenes
				?.get(cast.sceneId)
				?.tokens.get(cast.tokenIds[cast.actorIds.indexOf(actorId)]);
			if (!token) return;
			const { x, y } = token;
			const death = cast.death;
			await endSummon(owner, cast.id, actorId);
			if (!death) return;

			await grantTokenSummons(
				owner,
				death.uuid,
				death.count,
				{ sceneId: cast.sceneId, x, y, range: death.range },
				cast.sourceName,
			);
		});
		return;
	}
}
