import type { ActionConsequence, EffectNode } from '#types/effectTree.js';

function consequenceWithoutTempHp(on: ActionConsequence): ActionConsequence {
	const result: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(on)) {
		if (key === 'failedSaveBy' && value) {
			result[key] = Object.fromEntries(
				Object.entries(value as Record<number, EffectNode[]>).map(([by, nodes]) => [
					by,
					withoutTempHp(nodes),
				]),
			);
		} else result[key] = Array.isArray(value) ? withoutTempHp(value) : value;
	}
	return result as ActionConsequence;
}

/** The steps with no temp HP: no temp healing, and no effect that gives it. */
export function withoutTempHp(nodes: EffectNode[]): EffectNode[] {
	return nodes
		.filter((node) => !(node.type === 'healing' && node.healingType === 'tempHealing'))
		.map((node) => {
			if (node.type === 'applyEffect' && node.tempHealingNodeId) {
				return { ...node, tempHealingNodeId: null };
			}
			if (node.type === 'savingThrow' && node.sharedRolls) {
				const sharedRolls = withoutTempHp(node.sharedRolls) as typeof node.sharedRolls;
				const on = node.on ? consequenceWithoutTempHp(node.on) : node.on;
				return { ...node, sharedRolls, ...(on ? { on } : {}) };
			}
			if ((node.type === 'damage' || node.type === 'savingThrow') && node.on) {
				return { ...node, on: consequenceWithoutTempHp(node.on) };
			}
			return node;
		});
}
