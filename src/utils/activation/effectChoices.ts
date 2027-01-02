import { stepShapeOf } from '#stepKinds/stepShapes.js';
import type { EffectNode, OptionPool } from '#types/effectTree.js';
import type { OptionUses } from '#utils/summons/activeSummons.js';
import getDamageTypeLabel from '../damage/getDamageTypeLabel.js';
import localize from '../localize.js';

/** One alternative of a Choose one effect activation: a root step of its tree. */
export interface EffectChoice {
	healing?: boolean;
	uses?: OptionUses | null;
	id: string;
	label: string;
}

type RollData = Record<string, unknown>;

function valueAt(data: RollData, path: string): unknown {
	return path.split('.').reduce<unknown>((at, key) => (at as RollData | undefined)?.[key], data);
}

/** The formula with the creature's numbers in it, so the player reads 1d6+2 rather than 1d6+@will. */
function shownFormula(formula: string | undefined, rollData: RollData | undefined): string {
	const text = formula ?? '';
	if (!rollData) return text;
	return text.replace(/@([\w.]+)/g, (token, path: string) => {
		const value = valueAt(rollData, path);
		return typeof value === 'number' || typeof value === 'string' ? String(value) : token;
	});
}

function labelOfNode(node: EffectNode, rollData?: RollData): string {
	if (node.type === 'damage') {
		return localize('NIMBLE.activation.effectChoice.damage', {
			formula: shownFormula(node.formula, rollData),
			damageType: node.damageType ? getDamageTypeLabel(node.damageType) : '',
		}).trim();
	}

	if (node.type === 'healing') {
		const key =
			node.healingType === 'tempHealing'
				? 'NIMBLE.activation.effectChoice.tempHealing'
				: 'NIMBLE.activation.effectChoice.healing';
		return localize(key, { formula: shownFormula(node.formula, rollData) });
	}

	const kind = stepShapeOf(node)?.label() ?? node.type;
	const text = 'text' in node ? (node.text ?? '').trim() : '';
	return text ? `${kind}: ${text}` : kind;
}

function isRoot(node: EffectNode): boolean {
	return !!node && !node.parentNode;
}

/** The steps at the top of the tree, as the window offers them to the player. */
export function rootEffectChoices(
	effects: EffectNode[],
	rollData?: RollData,
	usesOf?: (pool: OptionPool, node: EffectNode) => OptionUses | null | undefined,
): EffectChoice[] {
	return (effects ?? []).filter(isRoot).map((node) => ({
		id: node.id,
		label: labelOfNode(node, rollData),
		...(node.usePool && usesOf
			? { uses: usesOf(node.usePool, node), healing: node.type === 'healing' }
			: {}),
	}));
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
