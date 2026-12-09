import type { Snippet } from 'svelte';
import type { NimbleChatMessage } from '../../src/documents/chatMessage.ts';

/** The props of the shell that the spell, feature and object cards share. */
export interface ActivationCardProps {
	messageDocument: NimbleChatMessage;
	heading: string;
	headingUuid: string | null;
	subheading: string;
	/** Off for a feature that only describes, such as a class or ancestry feature. */
	showsSteps?: boolean;
	tags?: Snippet;
	description?: Snippet;
	footer?: Snippet;
}

/** The props of the tail of an item card and an Inline Use row. */
export interface ActivationCardTailProps {
	/** Shown last, after the concentration line. */
	children?: Snippet;
}
