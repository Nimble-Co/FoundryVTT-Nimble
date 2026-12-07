import { type CardRequester, defineCardOperation } from './cardOperations.js';
import { cardOf } from './inlineUses.js';

interface UserDamageCard {
	applyUserDamageRequested(nodeId: string, requester: CardRequester): Promise<boolean>;
}

/** The owner of the creature that used the item asks the GM to deal it the damage of an outcome. */
export const requestApplyUserDamage = defineCardOperation<{ messageId: string; nodeId: string }>({
	type: 'applyUserDamage',
	noGmKey: 'NIMBLE.chat.noGmToApplyDamage',
	parse(raw) {
		const { messageId, nodeId } = raw;
		if (typeof messageId !== 'string' || !messageId) return null;
		if (typeof nodeId !== 'string' || !nodeId) return null;
		return { messageId, nodeId };
	},
	async run(payload, requester) {
		const card = cardOf<Partial<UserDamageCard>>(payload.messageId);
		return (await card?.applyUserDamageRequested?.(payload.nodeId, requester)) ?? false;
	},
});
