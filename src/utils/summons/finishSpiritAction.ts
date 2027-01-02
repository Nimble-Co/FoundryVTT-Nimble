import { SYSTEM_ID } from '#system';
import type { EffectNode } from '#types/effectTree.js';
import { keyedQueue } from '../keyedQueue.js';
import localize from '../localize.js';
import { ACTIVE_SUMMONS_FLAG, activeSummonsOf } from './activeSummons.js';
import { endSummon } from './summonCreature.js';

const actions = keyedQueue();

/** Serialize submissions for this cast, including two windows opened on its last heal. */
export default function finishSpiritAction(
	actor: Actor,
	castId: string,
	activation: { effects?: EffectNode[] },
	finish: () => Promise<ChatMessage | null>,
): Promise<ChatMessage | null> {
	return actions.run(castId, async () => {
		if (!activeSummonsOf(actor).some((cast) => cast.id === castId)) {
			ui.notifications?.warn(localize('NIMBLE.summons.heals.ended'));
			return null;
		}

		// The finished activation contains only the chosen branch. Applying the resulting
		// card to a target later must never spend another heal.
		const card = await finish();
		if (!card || !activation.effects?.some((node) => !node.parentNode && node.type === 'healing'))
			return card;
		const casts = activeSummonsOf(actor);
		const heals = casts.find((cast) => cast.id === castId)?.heals;
		if (!heals) return card;
		if (heals.remaining === 1) {
			await endSummon(actor, castId);
		} else if (heals.remaining > 1) {
			await actor.setFlag(
				SYSTEM_ID,
				ACTIVE_SUMMONS_FLAG,
				casts.map((cast) =>
					cast.id === castId
						? { ...cast, heals: { ...heals, remaining: heals.remaining - 1 } }
						: cast,
				),
			);
		}
		return card;
	});
}
