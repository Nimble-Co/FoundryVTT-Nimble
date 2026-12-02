import type { Format, Localize } from './sheetSource.ts';

/** What a tab counts in its Unusable group: "9 features". */
export type UnusableNoun = 'features' | 'spells' | 'objects' | 'actions' | 'effects' | 'abilities';

/** The group at the bottom of a tab with what the actor cannot use while transformed. It starts closed. */
export interface UnusableGroup<Row> {
	/** the open state of the group, one per tab */
	id: `unusable-${UnusableNoun}`;
	label: string;
	/** the number, with the noun of the tab */
	note: string;
	rows: Row[];
}

const COUNT = 'NIMBLE.actorSheet.shared.unusable';

/** Null when nothing in the tab is Unusable, as with no Form. */
export function unusableGroup<Row>(
	rows: Row[],
	noun: UnusableNoun,
	text: { localize: Localize; format: Format },
): UnusableGroup<Row> | null {
	if (!rows.length) return null;
	return {
		id: `unusable-${noun}`,
		label: text.localize('NIMBLE.transformation.unusable.reason'),
		note:
			rows.length === 1
				? text.localize(`${COUNT}.one.${noun}`)
				: text.format(`${COUNT}.many.${noun}`, { count: String(rows.length) }),
		rows,
	};
}
