import { describe, expect, it } from 'vitest';
import type { ActorTransformSettingsLines } from '#types/components/ActorTransformDialog.d.ts';
import { actorTransformAdvancedRows } from '../actorTransformAdvancedRows.js';

type Numbers = Record<string, { keep: boolean; higher?: boolean }>;

const ROW_LABELS: Record<string, string> = {
	hp: 'HP',
	armor: 'Armor',
	saves: 'Saves',
	speeds: 'Speeds',
	size: 'Size',
	defenses: 'Resistances and immunities',
};

function linesOf({
	numbers,
	abilities = { features: true, actions: true, bloodied: false, lastStand: false },
	atEnd = { hp: false, tempHp: false, wounds: true, pools: false },
	look = { name: 'own', art: 'form', vision: 'own', light: 'own' },
}: {
	numbers: Numbers;
	abilities?: Record<string, boolean> | null;
	atEnd?: Record<string, boolean>;
	look?: Record<string, string>;
}): ActorTransformSettingsLines {
	const lookLabels: Record<string, string> = {
		name: 'Name',
		art: 'Art and portrait',
		vision: 'Vision',
		light: 'Light',
	};
	return {
		numbers: Object.entries(numbers).map(([row, boxes]) => ({
			row,
			label: ROW_LABELS[row],
			locked: false,
			result: '',
			...boxes,
		})),
		look: Object.entries(look).map(([part, value]) => ({
			part,
			label: lookLabels[part],
			value,
			options:
				part === 'name'
					? [
							{ value: 'own', label: 'Tessa' },
							{ value: 'form', label: 'Owl' },
							{ value: 'both', label: 'Tessa (Owl)' },
						]
					: [
							{ value: 'own', label: "Tessa's" },
							{ value: 'form', label: "Owl's" },
						],
		})),
		abilities: abilities && {
			heading: 'From the Owl',
			boxes: Object.entries(abilities).map(([kind, on]) => ({
				kind,
				label: {
					features: 'Features',
					actions: 'Actions',
					bloodied: 'Bloodied',
					lastStand: 'Last Stand',
				}[kind],
				on,
			})),
			actionCost: null,
		},
		atEnd: {
			help: '',
			boxes: Object.entries(atEnd).map(([value, kept]) => ({
				value,
				label: { hp: 'HP', tempHp: 'Temp HP', wounds: 'Wounds', pools: 'Dice pools' }[value],
				kept,
			})),
		},
		keep: { help: '', groups: [] },
		numbersHelp: '',
		resultHeading: '',
		heroCreatureNote: '',
		hpPart: null,
	} as unknown as ActorTransformSettingsLines;
}

const KEEP_HP_AND_ARMOR: Numbers = {
	hp: { keep: true },
	armor: { keep: true },
	saves: { keep: false, higher: true },
	speeds: { keep: false, higher: true },
	size: { keep: false },
	defenses: { keep: true },
};

const summaries = (lines: ActorTransformSettingsLines, unusable = '11 items') =>
	Object.fromEntries(
		actorTransformAdvancedRows({ parts: lines, creature: 'Owl', unusable }).map(
			({ part, summary }) => [part, summary],
		),
	);

describe('the rows under Advanced in the Transform window', () => {
	it('gives each part a heading, in the order of the window', () => {
		const rows = actorTransformAdvancedRows({
			parts: linesOf({ numbers: KEEP_HP_AND_ARMOR }),
			creature: 'Owl',
			unusable: '11 items',
		});

		expect(rows.map(({ part, label }) => [part, label])).toEqual([
			['numbers', 'Numbers'],
			['keep', 'Features, spells and items'],
			['abilities', 'From the Owl'],
			['look', 'Look'],
			['atEnd', 'When the transformation ends'],
		]);
	});

	it('says which numbers stay and which use the higher one', () => {
		expect(summaries(linesOf({ numbers: KEEP_HP_AND_ARMOR })).numbers).toBe(
			'Keep: HP, Armor, Resistances and immunities; Use higher: Saves, Speeds',
		);
	});

	it('says when all numbers come from the creature', () => {
		const numbers = Object.fromEntries(
			Object.keys(KEEP_HP_AND_ARMOR).map((row) => [row, { keep: false, higher: false }]),
		);

		expect(summaries(linesOf({ numbers })).numbers).toBe('All from the Owl.');
	});

	it('counts the Unusable items', () => {
		expect(summaries(linesOf({ numbers: KEEP_HP_AND_ARMOR })).keep).toBe('Unusable: 11 items');
		expect(summaries(linesOf({ numbers: KEEP_HP_AND_ARMOR }), 'None').keep).toBe('Unusable: None');
	});

	it('names the abilities that the creature gives', () => {
		expect(summaries(linesOf({ numbers: KEEP_HP_AND_ARMOR })).abilities).toBe('Features, Actions');

		const none = linesOf({
			numbers: KEEP_HP_AND_ARMOR,
			abilities: { features: false, actions: false, bloodied: false, lastStand: false },
		});
		expect(summaries(none).abilities).toBe('None');
	});

	it('has no abilities row when the creature gives no abilities', () => {
		const rows = summaries(linesOf({ numbers: KEEP_HP_AND_ARMOR, abilities: null }));

		expect(rows).not.toHaveProperty('abilities');
	});

	it('says whose each part of the look is', () => {
		expect(summaries(linesOf({ numbers: KEEP_HP_AND_ARMOR })).look).toBe(
			"Name: Tessa, Art and portrait: Owl's, Vision: Tessa's, Light: Tessa's",
		);
	});

	it('says which values the actor keeps at the end', () => {
		expect(summaries(linesOf({ numbers: KEEP_HP_AND_ARMOR })).atEnd).toBe('Keep: Wounds');

		const back = linesOf({
			numbers: KEEP_HP_AND_ARMOR,
			atEnd: { hp: false, tempHp: false, wounds: false, pools: false },
		});
		expect(summaries(back).atEnd).toBe('All go back to what they were before.');

		const all = linesOf({
			numbers: KEEP_HP_AND_ARMOR,
			atEnd: { hp: true, tempHp: true, wounds: true, pools: true },
		});
		expect(summaries(all).atEnd).toBe('All keep their current values.');
	});
});
