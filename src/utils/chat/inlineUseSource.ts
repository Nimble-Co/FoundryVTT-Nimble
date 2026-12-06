import { showDiceAnimation } from '#utils/rolls/showDiceAnimation.js';
import type { InlineUseSource } from './inlineUses.js';

interface UseChatData {
	rolls?: unknown[];
	flags?: Record<string, unknown>;
	[key: string]: unknown;
}

const rollData = (roll: unknown) => (typeof roll === 'string' ? roll : JSON.stringify(roll));

/**
 * The stored data of an Inline Use: the card data of the use as plain data. Dice So Nice skips it,
 * as its dice are thrown on its host card.
 */
export function inlineUseSource(chatData: UseChatData, useId: string): InlineUseSource {
	const { sound: _sound, rolls = [], ...rest } = chatData;
	const data = JSON.parse(JSON.stringify({ ...rest, rolls: rolls.map(rollData) }));
	foundry.utils.setProperty(data, 'flags.dice-so-nice.skip', true);
	return { ...data, _id: useId, timestamp: Date.now() };
}

/** Throws the dice of an Inline Use for the readers of its host card, unless the use threw none. */
export function throwInlineUseDice(chatData: UseChatData, hostId: string | null | undefined): void {
	const skip = (chatData.flags?.['dice-so-nice'] as { skip?: boolean } | undefined)?.skip;
	const rolls = (chatData.rolls ?? []).filter((roll) => typeof roll === 'object' && roll);
	if (skip || !hostId || rolls.length < 1) return;
	void (async () => {
		for (const roll of rolls) await showDiceAnimation(roll as never, hostId);
	})().catch((error) => console.error('Nimble | Could not throw the dice of a use.', error));
}
