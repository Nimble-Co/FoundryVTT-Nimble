import type { LineChoice } from '#types/cardEvent.d.ts';

/** The Choose one name of a rule's line, for its creature. Undefined when the rule has none. */
export function lineChoice(
	name: string | undefined,
	holder: { uuid?: string | null } | null | undefined,
): LineChoice | undefined {
	const trimmed = (name ?? '').trim();
	return trimmed && holder?.uuid ? { name: trimmed, holderUuid: holder.uuid } : undefined;
}
