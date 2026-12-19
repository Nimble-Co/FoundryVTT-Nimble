export interface ItemHeaderProps {
	item: {
		readonly reactive: { name: string };
		update(changes: { name: string }): unknown;
	};
	placeholder?: string;
	/** The name shown in place of the document's own, as for an unidentified object. */
	shownName?: string | null;
	readonly?: boolean;
}
