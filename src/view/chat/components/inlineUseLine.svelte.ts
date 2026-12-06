import { SvelteMap } from 'svelte/reactivity';
import type { NimbleChatMessage } from '#documents/chatMessage.ts';
import type { CardEvent, CardEventText } from '#types/cardEvent.d.ts';
import { inlineUseSummary, inlineUseWaits } from '#utils/chat/inlineUseState.js';
import { cardOf } from '#utils/chat/inlineUses.js';

/** Show or Hide of each Inline Use on this client. Not stored: a reload goes back to the default. */
const shown = new SvelteMap<string, boolean>();

export interface InlineUseLine {
	use: NimbleChatMessage;
	/** The name of the item used. */
	name: string;
	/** The rows show: a step waits for a click, or the reader chose Show. */
	open: boolean;
	/** What the use did, while its rows are hidden. */
	summary: CardEventText | null;
	toggle(): void;
}

/** The Inline Use that a line heads, and how the line shows it. Null for any other line. */
export function inlineUseLine(event: CardEvent): InlineUseLine | null {
	const useId = event.useId;
	const use = useId ? cardOf<NimbleChatMessage>(useId) : undefined;
	if (!useId || !use) return null;
	const card = use.reactive;
	const open = shown.get(useId) ?? inlineUseWaits(card as never);
	const system = card.system as { spellName?: string; name?: string | { public?: string } };
	const name =
		system.spellName ?? (typeof system.name === 'string' ? system.name : system.name?.public) ?? '';
	return {
		use,
		name,
		open,
		summary: open ? null : inlineUseSummary(card as never),
		toggle: () => shown.set(useId, !open),
	};
}
