import { ruleLabel, rulesOfType } from '#utils/actor/actorRules.js';

/** A rule that lets Hit Dice heal Wounds in place of HP. */
interface HitDiceWoundHeal {
	label: string;
	hpPerWound: number;
}

/** The hero's rule that lets Hit Dice heal Wounds. With two, the one with the lowest HP for each Wound. */
function hitDiceWoundHealOf(
	actor: { rules?: unknown } | null | undefined,
): HitDiceWoundHeal | null {
	let best: HitDiceWoundHeal | null = null;
	for (const rule of rulesOfType(actor, 'hitDiceHealWounds')) {
		if (!rule.appliesTo()) continue;
		const hpPerWound = Math.floor(Number(rule.hpPerWound));
		if (!Number.isFinite(hpPerWound) || hpPerWound < 1) continue;
		if (best && best.hpPerWound <= hpPerWound) continue;
		best = { label: ruleLabel(rule), hpPerWound };
	}
	return best;
}

export type { HitDiceWoundHeal };
export { hitDiceWoundHealOf };
