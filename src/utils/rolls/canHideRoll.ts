/** Only a GM can hide a roll, and only the roll of a creature that is not a hero. */
export function canHideRoll(actor: { type?: string } | null | undefined): boolean {
	return !!game.user?.isGM && actor?.type !== 'character';
}
