import { getContext } from 'svelte';
import type { NimbleChatMessage } from '#documents/chatMessage.ts';
import { stepRecipients } from '#utils/chat/applyEffectFromCard.ts';
import { runCardAction } from '#utils/chat/cardActions.ts';
import { changesCard, mayClickStep } from '#utils/chat/cardStepRun.ts';

/**
 * A step row on a card: the card, whether this user may click the step, whether it has a
 * creature to go to, and one click at a time. A player who may click it but cannot change
 * the card asks the GM to run it. Call it while the component starts.
 */
export function createCardStep(
	nodeId: () => string,
	run: (card: NimbleChatMessage) => Promise<unknown>,
) {
	const messageDocument = getContext<NimbleChatMessage | undefined>('messageDocument');
	let busy = $state(false);

	return {
		/**
		 * Null when the row is not on a card. The step's creatures are its user, or the card's
		 * targets that are not larger than the step allows.
		 */
		rowContext(node: {
			recipient: 'self' | 'targets' | 'savers' | 'heroes';
			largestTargetSize?: string | null;
		}) {
			const card = messageDocument?.reactive;
			if (!card) return null;
			const hasRecipient = stepRecipients(card, node).length > 0;
			return {
				card,
				canApply: mayClickStep(card, node.recipient),
				hasRecipient,
				targetsTooLarge:
					!hasRecipient &&
					!!node.largestTargetSize &&
					stepRecipients(card, { recipient: node.recipient }).length > 0,
			};
		},
		get busy() {
			return busy;
		},
		async apply() {
			if (!messageDocument || busy) return;
			busy = true;
			try {
				if (changesCard(messageDocument)) await run(messageDocument);
				else await runCardAction(messageDocument, { name: 'step', nodeId: nodeId() });
			} finally {
				busy = false;
			}
		},
	};
}
