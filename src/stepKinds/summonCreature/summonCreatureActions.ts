import type { SummonCreatureNode } from '#types/effectTree.js';
import type { StepActions } from '#types/stepKind.d.ts';
import { summonFromCard } from '#utils/chat/summonFromCard.js';
import localize from '#utils/localize.js';

export const summonCreatureActions: StepActions<SummonCreatureNode> = {
	run: (card, node) => summonFromCard(card, node),
	chipName: (node) => node.text.trim() || localize('NIMBLE.activationEffects.summonCreature'),
};
