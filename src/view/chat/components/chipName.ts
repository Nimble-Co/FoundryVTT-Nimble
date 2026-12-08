import { stepActionsOf } from '#stepKinds/stepActions.js';
import type { UseChip } from '#types/stepKind.d.ts';
import { chipNode } from './inlineUseGroups.ts';

/** The short word of a chip, for the line that folds the chips of other users. */
export function chipName(chip: UseChip, card: unknown): string {
	const node = chipNode(chip);
	return stepActionsOf(node)?.chipName?.(node, card, chip) ?? '';
}
