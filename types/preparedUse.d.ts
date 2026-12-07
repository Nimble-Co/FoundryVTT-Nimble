/** An item use that can go ahead. Until `finish`, it has changed nothing: to drop it, do not call it. */
export interface PreparedUse {
	/** Roll, spend the costs and post the card. Null when there is no card. Call it once. */
	finish(): Promise<ChatMessage | null>;
}
