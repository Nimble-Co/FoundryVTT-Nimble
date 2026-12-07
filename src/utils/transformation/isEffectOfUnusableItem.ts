import type { FormHolder } from './currentForm.js';
import type { FormPart } from './formPart.js';
import type { GroupedItem } from './keepGroupOf.js';
import { unusableReason } from './unusableReason.js';

interface ItemEffect {
	transfer?: boolean;
	parent: ({ documentName?: string; actor?: FormHolder | null } & FormPart & GroupedItem) | null;
}

/** An always-on effect of an item that is Unusable now. Effects that were applied to the actor stay on. */
export function isEffectOfUnusableItem({ transfer, parent }: ItemEffect): boolean {
	if (!transfer || parent?.documentName !== 'Item' || !parent.actor) return false;
	return !!unusableReason(parent.actor, parent);
}
