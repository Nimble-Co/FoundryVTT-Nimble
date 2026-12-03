/** A Form that a user started by hand, not one that an item's effect made. */
export function isManualForm(effect: { origin?: string | null; system?: unknown }): boolean {
	return !!(effect.system as { form?: unknown } | null | undefined)?.form && !effect.origin;
}
