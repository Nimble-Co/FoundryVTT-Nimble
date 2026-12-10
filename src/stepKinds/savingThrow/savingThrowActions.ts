import type { SavingThrowNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';

export const savingThrowActions: StepActions<SavingThrowNode> = {
	chipName: (node) => {
		const saves = CONFIG.NIMBLE.saves as Record<string, string>;
		return saves[`${node.saveType ?? node.savingThrowType}Save`] ?? saves.save ?? '';
	},
};
