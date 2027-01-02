import { stepShapeOf } from '#stepKinds/stepShapes.js';
import type { EffectNode } from '#types/effectTree.js';
import getDamageTypeLabel from '../damage/getDamageTypeLabel.js';
import localize from '../localize.js';

/** One alternative of a Choose one effect activation: a root step of its tree. */
export interface EffectChoice {
	id: string;
	label: string;
}

function labelOfNode(node: EffectNode): string {
	if (node.type === 'damage') {
		return localize('NIMBLE.activation.effectChoice.damage', {
			formula: node.formula ?? '',
			damageType: node.damageType ? getDamageTypeLabel(node.damageType) : '',
		}).trim();
	}

	if (node.type === 'healing') {
		const key =
			node.healingType === 'tempHealing'
				? 'NIMBLE.activation.effectChoice.tempHealing'
				: 'NIMBLE.activation.effectChoice.healing';
		return localize(key, { formula: node.formula ?? '' });
	}

	const kind = stepShapeOf(node)?.label() ?? node.type;
	const text = 'text' in node ? (node.text ?? '').trim() : '';
	return text ? `${kind}: ${text}` : kind;
}

function isRoot(node: EffectNode): boolean {
	return !!node && !node.parentNode;
}

/** The steps at the top of the tree, as the window offers them to the player. */
export function rootEffectChoices(effects: EffectNode[]): EffectChoice[] {
	return (effects ?? []).filter(isRoot).map((node) => ({ id: node.id, label: labelOfNode(node) }));
}

/** The tree with only the chosen root and its subtree. An id no root has keeps the tree whole. */
export function keepChosenEffect(effects: EffectNode[], id: string): EffectNode[] {
	const nodes = effects ?? [];
	if (!nodes.some((node) => isRoot(node) && node.id === id)) return nodes;

	const kept = new Set<string>([id]);
	let growing = true;
	while (growing) {
		growing = false;
		for (const node of nodes) {
			if (node.parentNode && kept.has(node.parentNode) && !kept.has(node.id)) {
				kept.add(node.id);
				growing = true;
			}
		}
	}

	return nodes.filter((node) => kept.has(node.id));
}
