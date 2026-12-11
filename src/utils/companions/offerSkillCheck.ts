import type { SkillKeyType } from '#types/skillKey.js';
import localize from '#utils/localize.js';

interface CheckRoller {
	rollSkillCheckToChat?(
		skill: SkillKeyType,
		options: { dc?: number | null; checkHint?: string },
	): Promise<unknown>;
	rollSkillCheck?(
		skill: SkillKeyType,
		options: { dc?: number | null; checkHint?: string },
	): Promise<unknown>;
}

/** What the offered check came to. `unrolled` is a creature with no skill to roll. */
export type OfferCheckResult =
	| { kind: 'rolled'; total: number }
	| { kind: 'cancelled' }
	| { kind: 'unrolled' };

function totalOf(card: unknown): number | null {
	if (!card || typeof card !== 'object') return null;
	const record = card as {
		total?: unknown;
		roll?: { total?: unknown };
		rolls?: Array<{ total?: unknown }>;
	};
	const candidates = [record.rolls?.[0]?.total, record.roll?.total, record.total];
	for (const candidate of candidates) {
		if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
	}
	return null;
}

/**
 * Rolls the check an offered ability asks for, from the creature taking it up.
 *
 * It goes through the same call the skill on the sheet does, so the roll dialog opens with its
 * usual advantage, situational bonus and visibility controls rather than a parallel one. The
 * creature taking the offer rolls it: "Make a DC 10 Influence check" is addressed to whoever is
 * setting Stompy off, not to Stompy.
 *
 * A creature with no skills - a monster - has nothing to roll, and the table judges it instead.
 */
export default async function offerSkillCheck(
	roller: CheckRoller,
	skill: SkillKeyType,
	dc: number | null,
	sourceName: string,
): Promise<OfferCheckResult> {
	const roll = roller.rollSkillCheckToChat ?? roller.rollSkillCheck;
	if (!roll) return { kind: 'unrolled' };

	const card = await roll.call(roller, skill, {
		dc,
		checkHint: localize('NIMBLE.companions.offerCheckHint', { source: sourceName }),
	});
	const total = totalOf(card);
	// A closed dialog posts nothing. The offer stays available.
	if (total == null) return { kind: 'cancelled' };
	return { kind: 'rolled', total };
}
