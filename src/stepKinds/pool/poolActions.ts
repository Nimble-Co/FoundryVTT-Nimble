import type { PoolNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';

export const poolActions: StepActions<PoolNode> = {
	chipName: (node) => node.poolIdentifier,
};
