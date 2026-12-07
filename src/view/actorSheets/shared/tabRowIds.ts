interface WithRows {
	rows: { id: string }[];
	subgroups?: { rows: { id: string }[] }[];
}

/** The id of every row of a tab, under subheadings and in the Unusable group too, for Expand all. */
export function tabRowIds(groups: WithRows[], unusable: WithRows | null): string[] {
	return [...groups, ...(unusable ? [unusable] : [])].flatMap((group) => [
		...group.rows.map((row) => row.id),
		...(group.subgroups ?? []).flatMap((sub) => sub.rows.map((row) => row.id)),
	]);
}
