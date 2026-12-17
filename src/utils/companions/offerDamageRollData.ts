const SUMMONER_LEVEL = '@summonerLevel';
const CHECK_TOTAL = '@checkTotal';

export interface OfferDamageInput {
	formulas: readonly string[];
	/** The summoning hero's character level, when this use found that hero. */
	summonerLevel: number | null;
	/** The check total this use is using. Null when the formula does not need one yet. */
	checkTotal: number | null;
}

export type OfferDamageRollData =
	| { ok: true; rollData: Record<string, number>; fastForward: boolean }
	| { ok: false; reason: 'missingSummoner' };

function mentions(formulas: readonly string[], reference: string): boolean {
	return formulas.some((formula) => formula.includes(reference));
}

/**
 * The numbers an offered item's formulas read for this one use.
 *
 * `@summonerLevel` is the hero who summoned the creature, and `@checkTotal` is the check the
 * creature taking the offer just made. A formula that asks for the level and has no hero to read
 * is refused: the creature's own level is a different number, and it is not a stand-in.
 */
export default function offerDamageRollData(input: OfferDamageInput): OfferDamageRollData {
	const needsLevel = mentions(input.formulas, SUMMONER_LEVEL);
	const needsCheck = mentions(input.formulas, CHECK_TOTAL);
	if (needsLevel && input.summonerLevel == null) return { ok: false, reason: 'missingSummoner' };

	const rollData: Record<string, number> = {};
	if (needsLevel && input.summonerLevel != null) rollData.summonerLevel = input.summonerLevel;
	if (needsCheck && input.checkTotal != null) rollData.checkTotal = input.checkTotal;

	const levelReady = !needsLevel || input.summonerLevel != null;
	const checkReady = !needsCheck || input.checkTotal != null;
	return {
		ok: true,
		rollData,
		fastForward: (needsLevel || needsCheck) && levelReady && checkReady,
	};
}
