import { SYSTEM_ID } from '#system';
import type { OptionPool } from '#types/effectTree.js';
import { withRuleCharge } from '../chargePool/ruleChargeGate.js';
import { keyedQueue } from '../keyedQueue.js';
import localize from '../localize.js';
import { ACTIVE_SUMMONS_FLAG, activeSummonsOf } from '../summons/activeSummons.js';
import { endSummon } from '../summons/summonCreature.js';

const actions = keyedQueue();

/** Serialize the last use across open windows. Only the posted choice spends a use. */
export default function finishOptionUse(
	actor: Actor,
	castId: string | undefined,
	option: OptionPool | undefined,
	finish: () => Promise<ChatMessage | null>,
): Promise<ChatMessage | null> {
	const post = async () => {
		const current = activeSummonsOf(actor).find((cast) => cast.id === castId);
		if (castId && !current) {
			ui.notifications?.warn(localize('NIMBLE.summons.heals.ended'));
			return null;
		}
		if (!option) return finish();
		const id = option.identifier;
		if (!id) return null;
		if (option.source === 'charge') {
			let card: ChatMessage | null = null;
			await withRuleCharge(actor, id, async () => {
				card = await finish();
				return card;
			});
			return card;
		}

		// Older saves have no cost to reconstruct a pool from. Keep those casts usable.
		if (current && !current.usePools) return finish();
		const pool = current?.usePools?.find((entry) => entry.identifier === id);
		if (!pool || pool.remaining < 1) {
			ui.notifications?.warn(localize('NIMBLE.summons.poolEmpty', { pool: id }));
			return null;
		}

		const card = await finish();
		if (!card) return null;
		const casts = activeSummonsOf(actor);
		const cast = casts.find((entry) => entry.id === castId);
		const spent = cast?.usePools?.find((entry) => entry.identifier === id);
		if (!cast || !spent || spent.remaining < 1) return card;
		if (spent.remaining === 1 && spent.dismissWhenEmpty) {
			await endSummon(actor, cast.id);
		} else {
			const usePools = cast.usePools?.map((entry) =>
				entry === spent ? { ...entry, remaining: entry.remaining - 1 } : entry,
			);
			await actor.setFlag(
				SYSTEM_ID,
				ACTIVE_SUMMONS_FLAG,
				casts.map((entry) => (entry === cast ? { ...entry, usePools } : entry)),
			);
		}
		return card;
	};
	return castId ? actions.run(castId, post) : post();
}
