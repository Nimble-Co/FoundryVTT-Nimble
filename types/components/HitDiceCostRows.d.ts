import type { HitDiceCostRow } from '../../src/view/dialogs/resourceAmounts.svelte.ts';

export interface HitDiceCostRowsProps {
	/** Each Hit Dice cost of the use, with one row for each die size the hero has. */
	costs: ReadonlyArray<{ id: string; rows: readonly HitDiceCostRow[] }>;
	onadjust: (key: string, delta: number) => void;
	/** Sets a typed count and gives the count kept, after the clamp. */
	onset: (key: string, value: number) => number;
}
