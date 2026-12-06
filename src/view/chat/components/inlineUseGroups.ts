import type { DamageNode, DamageOutcomeNode, EffectNode, TextNode } from '#types/effectTree.js';
import { isDamageGroup } from './damageGroup.ts';

/** One chip of an Inline Use: the damage of the card as one chip, or one other step. */
export type UseChip =
	| { kind: 'damage'; nodes: Array<DamageNode | DamageOutcomeNode> }
	| { kind: 'step'; node: EffectNode };

export interface UseGroups {
	/** The steps that go to the targets of the use. */
	targets: UseChip[];
	/** The steps that go to the creature that made the use. */
	self: UseChip[];
	notes: TextNode[];
}

/** Whether a step goes to the creature that made the use, not to its targets. */
function goesToUser(node: EffectNode): boolean {
	switch (node.type) {
		case 'healing':
		case 'applyEffect':
		case 'wound':
		case 'endConditions':
		case 'move':
			return node.recipient === 'self';
		case 'useItem':
		case 'pool':
			return true;
		default:
			return false;
	}
}

/** The steps of a use, by the creature they go to, in step order. */
export function inlineUseGroups(nodeGroups: readonly (readonly EffectNode[])[]): UseGroups {
	const groups: UseGroups = { targets: [], self: [], notes: [] };
	for (const group of nodeGroups) {
		if (group.length < 1) continue;
		if (isDamageGroup(group)) {
			groups.targets.push({
				kind: 'damage',
				nodes: group as Array<DamageNode | DamageOutcomeNode>,
			});
			continue;
		}
		for (const node of group) {
			if (node.type === 'note') groups.notes.push(node);
			else (goesToUser(node) ? groups.self : groups.targets).push({ kind: 'step', node });
		}
	}
	return groups;
}

/** The chips of one part of a use: those for the viewer, or those for other users. */
export type UsePart = Pick<UseGroups, 'targets' | 'self'>;

/** The node that decides who clicks a chip. */
export const chipNode = (chip: UseChip): EffectNode =>
	chip.kind === 'damage' ? (chip.nodes[0] as EffectNode) : chip.node;

/** The groups split into the chips for the viewer and the chips for other users, in step order. */
export function splitByViewer(
	groups: UsePart,
	isViewers: (chip: UseChip) => boolean,
): { mine: UsePart; theirs: UsePart } {
	const part = (keep: boolean): UsePart => ({
		targets: groups.targets.filter((chip) => isViewers(chip) === keep),
		self: groups.self.filter((chip) => isViewers(chip) === keep),
	});
	return { mine: part(true), theirs: part(false) };
}
