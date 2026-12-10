import { stepActionsOf } from '#stepKinds/stepActions.js';
import { systemHookName } from '#system';
import type { EffectNode } from '#types/effectTree.js';
import type { EffectCard } from '#utils/chat/applyEffectFromCard.js';
import { keyedQueue } from '#utils/keyedQueue.js';
import { findNodesByContexts } from '#utils/treeManipulation/findNodesByContexts.js';
import { isRuleAutomationEnabled } from '../settings/automationSettings.js';

interface UseCardSystem {
	activation?: { effects?: EffectNode[] } | null;
	isCritical?: boolean;
	isMiss?: boolean;
}

/** The outcome branches of the card's roll, as the card shows them. */
function outcomesOf(system: UseCardSystem): string[] {
	if (system.isCritical) return ['criticalHit', 'hit'];
	if (system.isMiss) return ['miss'];
	return ['hit'];
}

/**
 * The steps for the user that apply by themselves on use: at the root, or under the roll's
 * outcome. A step that waits for its button is not one.
 */
export function selfStepsOf(card: EffectCard): EffectNode[] {
	const system = (card.system ?? {}) as UseCardSystem;
	const tree = system.activation?.effects ?? [];
	return findNodesByContexts(tree, outcomesOf(system)).filter(
		(node) => stepActionsOf(node)?.onUse?.applies(node) ?? false,
	);
}

const steps = keyedQueue();

/** Applies one self step, unless the card shows that it already did. */
export function applySelfStep(card: EffectCard, node: EffectNode): Promise<void> {
	const apply = () => stepActionsOf(node)?.onUse?.apply(card, node) ?? Promise.resolve();
	if (!card.id) return apply();
	return steps.run(`${card.id}:${node.id}`, apply);
}

/**
 * Applies each self step to the user once the card exists. A step that did not take keeps its
 * button on the card. With Feature Effects off, every step keeps its button.
 */
export async function applySelfEffectsOnUse(card: EffectCard | null): Promise<void> {
	if (!card?.id || !isRuleAutomationEnabled()) return;
	for (const node of selfStepsOf(card)) await applySelfStep(card, node);
}

let registered = false;

/** `useItem` fires on the client that used the item, so the card's author applies the effects. */
export function registerSelfEffectsOnUseHooks(): void {
	if (registered) return;
	registered = true;
	Hooks.on(
		systemHookName('useItem') as never,
		((_item: unknown, card: EffectCard | null) => {
			void applySelfEffectsOnUse(card).catch((error) => {
				console.error('Nimble | Could not apply the effects of the item to its user.', error);
			});
		}) as never,
	);
}
