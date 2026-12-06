import { systemHookName } from '#system';
import type { EffectNode, SavingThrowNode } from '#types/effectTree.js';
import type { OfferCard } from '#types/movement.js';
import { cardOf } from '#utils/chat/inlineUses.js';
import { isActiveGM } from '#utils/isActiveGM.js';
import { saverMoveOffers } from '#utils/movement/movementOffers.js';
import { queueMovementOfferWrite } from '#utils/movement/queueMovementOfferWrite.js';
import { askedByOf } from '#utils/rolls/saveFromCard.js';
import { countsInSaveRun, saveRunResultChanges } from '#utils/rolls/saveRuns.js';
import { flattenEffectsTree } from '#utils/treeManipulation/flattenEffectsTree.js';
import type { NimbleSavePayload } from './ruleEventDispatch.js';

interface HostCard extends OfferCard {
	update(changes: Record<string, unknown>): Promise<unknown>;
}

interface SaveCard {
	flags?: Record<string, unknown>;
	system?: { tokenUuid?: string | null };
}

/**
 * Follows the result of a save that a card's save step asked for, on that card: a step that
 * repeats lists it in the saver's run, and each move for each creature that fails makes or takes
 * back the saver's move. A new save after the run is over counts for neither. Queued with the
 * other writes to the offers of the cards.
 */
export function followSaveRun(payload: NimbleSavePayload): Promise<void> {
	return queueMovementOfferWrite(async () => {
		const saveCard = game.messages?.get(payload.messageId) as unknown as SaveCard | undefined;
		const asked = askedByOf(saveCard as never);
		const host = asked ? cardOf<HostCard>(asked.cardId) : undefined;
		if (!saveCard || !asked || !host) return;
		const step = flattenEffectsTree((host.system?.activation?.effects ?? []) as EffectNode[]).find(
			(node): node is SavingThrowNode => node.id === asked.nodeId && node.type === 'savingThrow',
		);
		if (!step) return;

		const tokenUuid = asked.tokenUuid ?? saveCard.system?.tokenUuid ?? null;
		const actorUuid = (payload.actor as { uuid?: string | null }).uuid ?? null;
		if (step.repeat && !countsInSaveRun(host, step.id, tokenUuid ?? actorUuid, payload.messageId)) {
			return;
		}
		const changes: Record<string, unknown> = {
			...(step.repeat
				? saveRunResultChanges(
						host,
						step.id,
						{ tokenUuid, actorUuid },
						{ messageId: payload.messageId, outcome: payload.outcome },
					)
				: {}),
		};
		const offers = saverMoveOffers(host, {
			saveNodeId: step.id,
			messageId: payload.messageId,
			tokenUuid,
			outcome: payload.outcome,
		});
		if (offers) changes['system.movementOffers'] = offers;
		if (Object.keys(changes).length > 0) await host.update(changes);
	});
}

let registered = false;

/** `saveResolved` fires on the active GM, who can write every card. */
export function registerSaveRunHooks(): void {
	if (registered) return;
	registered = true;
	Hooks.on(
		systemHookName('saveResolved') as never,
		((payload: NimbleSavePayload) => {
			if (!isActiveGM()) return;
			void followSaveRun(payload).catch((error) => {
				console.error('Nimble | Could not follow a save result on its card.', error);
			});
		}) as never,
	);
}
