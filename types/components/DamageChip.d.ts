import type { DamageNode, DamageOutcomeNode } from '#types/effectTree.d.ts';

export interface DamageChipProps {
	/** The damage group of the card. */
	nodes: Array<DamageNode | DamageOutcomeNode>;
}
