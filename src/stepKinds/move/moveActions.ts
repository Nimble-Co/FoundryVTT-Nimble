import type { MoveNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

export const moveActions: StepActions<MoveNode> = {
	chipName: (node) =>
		localize(
			`NIMBLE.chat.events.inlineUse.${node.kind === 'forced' ? 'moveForcedBare' : 'moveBare'}`,
		),
};
