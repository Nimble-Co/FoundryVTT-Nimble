import type {
	ActorTransformAdvancedRow,
	ActorTransformSettingsLines,
} from '#types/components/ActorTransformDialog.d.ts';
import localize from '#utils/localize.js';

const TEXT = 'NIMBLE.transformation';
const ROWS = `${TEXT}.advancedRows`;

const pair = (label: string, value: string) => localize(`${ROWS}.pair`, { label, value });
const list = (labels: string[]) => labels.join(', ');

function numbersSummary(parts: ActorTransformSettingsLines, creature: string): string {
	const kept = parts.numbers.filter(({ keep }) => keep).map(({ label }) => label);
	const higher = parts.numbers.filter(({ higher }) => higher).map(({ label }) => label);
	const phrases = [
		kept.length ? pair(localize(`${TEXT}.numbers.keep`), list(kept)) : '',
		higher.length ? pair(localize(`${TEXT}.numbers.higher`), list(higher)) : '',
	].filter(Boolean);
	return phrases.length ? phrases.join('; ') : localize(`${ROWS}.allForm`, { creature });
}

/**
 * The rows under Advanced in the Transform window: each part of the settings, with one line that
 * says what it does now. `unusable` is the count of Unusable items, as the rail shows it.
 */
export function actorTransformAdvancedRows({
	parts,
	creature,
	unusable,
}: {
	parts: ActorTransformSettingsLines;
	creature: string;
	unusable: string;
}): ActorTransformAdvancedRow[] {
	const none = localize(`${TEXT}.numbers.none`);
	const abilities = parts.abilities;
	const keptAtEnd = parts.atEnd.boxes.filter(({ kept }) => kept).map(({ label }) => label);
	const rows: (ActorTransformAdvancedRow | null)[] = [
		{
			part: 'numbers',
			label: localize(`${TEXT}.numbers.heading`),
			summary: numbersSummary(parts, creature),
		},
		{
			part: 'keep',
			label: localize(`${TEXT}.keep.heading`),
			summary: pair(localize(`${TEXT}.summary.unusable`), unusable),
		},
		abilities && {
			part: 'abilities',
			label: abilities.heading,
			summary: list(abilities.boxes.filter(({ on }) => on).map(({ label }) => label)) || none,
		},
		{
			part: 'look',
			label: localize(`${TEXT}.look.heading`),
			summary: list(
				parts.look.map(({ label, value, options }) =>
					pair(label, options.find((option) => option.value === value)?.label ?? ''),
				),
			),
		},
		{
			part: 'atEnd',
			label: localize(`${TEXT}.atEnd.heading`),
			summary:
				keptAtEnd.length === 0
					? localize(`${ROWS}.allBack`)
					: keptAtEnd.length === parts.atEnd.boxes.length
						? localize(`${ROWS}.allKeep`)
						: pair(localize(`${TEXT}.numbers.keep`), list(keptAtEnd)),
		},
	];
	return rows.filter((row): row is ActorTransformAdvancedRow => !!row);
}
