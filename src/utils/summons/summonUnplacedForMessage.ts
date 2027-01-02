import type { EffectNode, SummonCreatureNode } from '#types/effectTree.js';
import type { EffectCard } from '../chat/applyEffectFromCard.js';
import { summonedFromStep, summonFromCard } from '../chat/summonFromCard.js';

function summonSteps(card: EffectCard): SummonCreatureNode[] {
	const effects =
		(card.system as { activation?: { effects?: EffectNode[] } } | undefined)?.activation?.effects ??
		[];
	return effects.filter((node): node is SummonCreatureNode => node.type === 'summonCreature');
}

/** Record every cast on use. A creature that needs a square waits for placement. */
export default async function summonUnplacedForMessage(card: EffectCard): Promise<void> {
	for (const node of summonSteps(card)) {
		if (!summonedFromStep(card, node.id)) await summonFromCard(card, node, 'post');
	}
}
