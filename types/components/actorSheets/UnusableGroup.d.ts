import type { Snippet } from 'svelte';

export interface UnusableGroupProps {
	/** "Unusable while transformed" */
	label: string;
	/** the number, with the noun of the tab: "9 features" */
	note: string;
	open: boolean;
	ontoggle: () => void;
	/** the rows, rendered only while the group is open */
	children: Snippet;
}
