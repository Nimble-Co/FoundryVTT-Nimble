import type { Snippet } from 'svelte';
import type { SheetUiState } from '#view/actorSheets/shared/sheetUiState.ts';
import type { UnusableGroupView } from '#view/actorSheets/shared/unusableGroup.ts';

export interface UnusableGroupProps {
	/** its label, its number and the key of its open state */
	group: Omit<UnusableGroupView<unknown>, 'rows'>;
	/** keeps the open state, which starts closed */
	ui: SheetUiState;
	/** the rows, rendered only while the group is open */
	children: Snippet;
}
