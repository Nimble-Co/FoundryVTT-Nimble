import type { DamageOutcomeNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import { damageActions } from '../damage/damageActions.js';

export const damageOutcomeActions: StepActions<DamageOutcomeNode> = {
	chipName: (node, card, chip) => damageActions.chipName?.(node as never, card, chip) ?? '',
};
