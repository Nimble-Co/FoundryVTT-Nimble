import { SvelteMap } from 'svelte/reactivity';
import type { NimbleChatMessage } from '#documents/chatMessage.ts';
import type { CardEvent, CardEventText } from '#types/cardEvent.d.ts';
import {
	clickersOf,
	foundryClickers,
	isViewersStep,
	useParts,
} from '#utils/chat/inlineUseClickers.js';
import {
	inlineUseClickSteps,
	inlineUseLeft,
	inlineUseSummary,
	useItemName,
} from '#utils/chat/inlineUseState.js';
import { cardOf } from '#utils/chat/inlineUses.js';

/** Show or Hide of each Inline Use on this client. Not stored: a reload goes back to the default. */
const shown = new SvelteMap<string, boolean>();

export interface InlineUseLine {
	use: NimbleChatMessage;
	/** The name of the item used. */
	name: string;
	/** The chips show: the reader opened the use. Folded by default. */
	open: boolean;
	/** The steps that wait for a click, until the first click. */
	left: number;
	/** Of those, the steps that this viewer is to click. */
	mine: number;
	/** What the use did, once nothing waits. */
	summary: CardEventText | null;
	toggle(): void;
}

/** The Inline Use that a line heads, and how the line shows it. Null for any other line. */
export function inlineUseLine(event: CardEvent): InlineUseLine | null {
	const useId = event.useId;
	const use = useId ? cardOf<NimbleChatMessage>(useId) : undefined;
	if (!useId || !use) return null;
	const card = use.reactive;
	const open = shown.get(useId) ?? false;
	const parts = useParts(card);
	const left = inlineUseLeft(card as never, parts);
	const viewer = { id: game.user?.id, isGM: game.user?.isGM === true };
	const mine = inlineUseClickSteps(card as never, parts).filter((node) =>
		isViewersStep(clickersOf(node, card, foundryClickers), viewer),
	).length;
	return {
		use,
		name: useItemName(card.system),
		open,
		left,
		mine,
		summary: left > 0 ? null : inlineUseSummary(card as never),
		toggle: () => shown.set(useId, !open),
	};
}
