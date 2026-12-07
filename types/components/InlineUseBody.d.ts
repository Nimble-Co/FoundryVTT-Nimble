import type { NimbleChatMessage } from '#documents/chatMessage.ts';

export interface InlineUseBodyProps {
	/** The Inline Use whose steps show. */
	use: NimbleChatMessage;
	/** The name of the group of rows, for a screen reader. */
	label: string;
}
