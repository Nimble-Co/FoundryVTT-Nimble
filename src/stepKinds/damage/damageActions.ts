import type { DamageNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import localize from '#utils/localize.js';

/** The damage of the card is one chip: its damage types, or Apply Damage. */
export const damageActions: StepActions<DamageNode> = {
	used: (card) => {
		const system = (card.system ?? {}) as { appliedDamage?: { targets?: unknown[] } | null };
		return (system.appliedDamage?.targets?.length ?? 0) > 0;
	},
	chipName: (_node, _card, chip) => {
		const damageTypes = CONFIG.NIMBLE.damageTypes as Record<string, string>;
		const types = chip.kind === 'damage' ? chip.nodes.map((each) => each.damageType) : [];
		const words = [...new Set(types.map((type) => (type ? damageTypes[type] : '')))];
		return words.filter(Boolean).join(' + ') || localize('NIMBLE.chat.applyDamage');
	},
};
