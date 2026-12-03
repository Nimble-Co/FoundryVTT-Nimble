import type { Snippet } from 'svelte';
import type { UnusableGroupView } from '#view/actorSheets/shared/unusableGroup.ts';

export interface UnusableGroupProps {
	/** its label, its number and the key of its open state */
	group: Omit<UnusableGroupView<unknown>, 'rows'>;
	/** it starts closed in each Form */
	open: boolean;
	ontoggle(): void;
	/** the rows, rendered only while the group is open */
	children: Snippet;
}
