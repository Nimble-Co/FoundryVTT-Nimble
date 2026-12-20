import type { ActionCostChange } from './useOption.d.ts';

/** An item use that can go ahead. Until `finish`, it has changed nothing: to drop it, do not call it. */
export interface PreparedUse {
	/** Roll, spend the costs and post the card. Null when there is no card. Call it once. */
	finish(): Promise<ChatMessage | null>;
	/**
	 * In place of `finish`, for a try that fails after its costs were approved: spend only the
	 * item's fixed charge cost, read with the use's context. No recovery is given.
	 */
	spendChargesOnly?(): Promise<boolean>;
	/** What the options chosen in its window, and its steps, change in its action cost. */
	actionCostChanges?: readonly ActionCostChange[];
}
