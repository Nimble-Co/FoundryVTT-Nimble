import type { EffectNode, SummonCreatureNode } from '#types/effectTree.js';
import type { EffectCard } from '../chat/applyEffectFromCard.js';
import { stepTakesASquare, summonedFromStep, summonFromCard } from '../chat/summonFromCard.js';

function summonSteps(card: EffectCard): SummonCreatureNode[] {
	const effects =
		(card.system as { activation?: { effects?: EffectNode[] } } | undefined)?.activation?.effects ??
		[];
	return effects.filter((node): node is SummonCreatureNode => node.type === 'summonCreature');
}

/**
 * The summon steps of a freshly posted card that nobody has to click.
 *
 * Where a token lands is a decision, so a creature that takes a square keeps its button. One that
 * takes none leaves nothing to decide, and the click would be bookkeeping.
 */
export function unplacedSummonSteps(card: EffectCard): SummonCreatureNode[] {
	return summonSteps(card).filter(
		(node) => !summonedFromStep(card, node.id) && !stepTakesASquare(card, node),
	);
}

/** Brings in every summon of the card that needs no square, as the card posts. */
export default async function summonUnplacedForMessage(card: EffectCard): Promise<void> {
	for (const node of unplacedSummonSteps(card)) await summonFromCard(card, node);
}
