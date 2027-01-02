import { keyedQueue } from '#utils/keyedQueue.js';
import { activeSummonsOf } from './activeSummons.js';
import summonCreature, { endSummon } from './summonCreature.js';
import type { SummonRules } from './summonRules.js';

type TokenRule = SummonRules & {
	type: string;
	disabled?: boolean;
	creatureUuid: string;
	identifier: string;
};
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

			const item = (await fromUuid(death.uuid)) as {
				name?: string;
				img?: string;
				system?: { rules?: TokenRule[] };
			} | null;
			const rules = item?.system?.rules?.filter(
				(rule) => rule.type === 'summon' && !rule.disabled && rule.presence === 'token',
			);
			if (!item || rules?.length !== 1 || !rules[0].creatureUuid) {
				ui.notifications?.warn('NIMBLE.summons.noRule', { localize: true });
				return;
			}
			const rule = rules[0];
			const source = item.name ?? cast.sourceName;
			// This grant has its own count. The cap on casting the referenced spell does not reduce it.
			const definition = {
				identifier: rule.identifier,
				source,
				sourceId: '',
				sourceImg: item.img ?? '',
				creatureUuid: rule.creatureUuid,
				resolvedMax: null,
				rules: rule,
			};
			for (let index = 0; index < death.count; index++) {
				await summonCreature({
					summoner: owner,
					definition,
					sourceUuid: death.uuid,
					sourceName: source,
					count: 1,
					deferPlacement: { origin: { sceneId: cast.sceneId, x, y, range: death.range } },
				});
			}
		});
		return;
	}
}
