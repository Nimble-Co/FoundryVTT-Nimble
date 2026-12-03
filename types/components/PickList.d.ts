export interface PickListOption {
	id: string;
	name: string;
	img?: string | null;
	info?: string;
}

export interface PickListProps {
	label: string;
	options: readonly PickListOption[];
	/** The id of the picked option. */
	picked: string;
	onpick(id: string): void;
}
