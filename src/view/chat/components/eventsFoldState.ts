import { SvelteMap } from 'svelte/reactivity';

// Per client and not stored: a reload goes back to the defaults.
const eventsFolded = new SvelteMap<string, boolean>();
const doneShown = new SvelteMap<string, boolean>();

export interface EventsFold {
	/** The lines of the Events part show. Open by default. */
	readonly open: boolean;
	/** The lines that wait for nothing show. Folded by default. */
	readonly doneOpen: boolean;
	toggle(): void;
	toggleDone(): void;
}

/** How this client shows the Events part of one card. */
export function eventsFold(cardId: () => string): EventsFold {
	return {
		get open() {
			return !(eventsFolded.get(cardId()) ?? false);
		},
		get doneOpen() {
			return doneShown.get(cardId()) ?? false;
		},
		toggle() {
			eventsFolded.set(cardId(), this.open);
		},
		toggleDone() {
			doneShown.set(cardId(), !this.doneOpen);
		},
	};
}

/** The chips of other users in an open use, shown on this client, by use id. Folded by default. */
export const othersShown = new SvelteMap<string, boolean>();
