/** Whether a cast with a Spell Option puts its caster in the targets of the card: no, yes, or yes with advantage on their save. */
export const CASTER_TARGETS = ['none', 'target', 'advantage'] as const;

export type CasterTarget = (typeof CASTER_TARGETS)[number];

/** The card flag of a caster in the targets: their token, and the roll mode of their saves from the card. */
export interface CasterSave {
	tokenUuid: string;
	rollMode: number;
}

export const CASTER_SAVE_FLAG = 'casterSave';

/** The stronger of two choices, so one option that adds advantage is not undone by another. */
export function strongerCasterTarget(a: CasterTarget, b: CasterTarget): CasterTarget {
	return CASTER_TARGETS.indexOf(a) >= CASTER_TARGETS.indexOf(b) ? a : b;
}

/** The card flag for the caster's token, or null when the cast does not target the caster. */
export function casterSaveOf(
	casterTarget: CasterTarget,
	tokenUuidOf: () => string | null | undefined,
): CasterSave | null {
	if (casterTarget === 'none') return null;
	const tokenUuid = tokenUuidOf();
	if (!tokenUuid) return null;
	return { tokenUuid, rollMode: casterTarget === 'advantage' ? 1 : 0 };
}
