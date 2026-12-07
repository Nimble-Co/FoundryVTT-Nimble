export interface PickListOption {
	id: string;
	name: string;
	img?: string | null;
	info?: string;
	/** The spell tier, for a list that shows one tier at a time. */
	tier?: number;
}

export interface PickListProps {
	label: string;
	options: readonly PickListOption[];
	/** The id of the picked option. */
	picked: string;
	onpick(id: string): void;
	/** Small rows with the info on the right, for a long list. */
	compact?: boolean;
	/** The label names the list for screen readers only. */
	labelHidden?: boolean;
}
