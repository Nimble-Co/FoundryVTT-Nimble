import { tick } from 'svelte';
import type {
	TransformDialogProps,
	TransformLookLine,
	TransformNumberLine,
} from '#types/components/TransformDialog.d.ts';
import type { TransformableActor } from '#types/transformation.d.ts';
import { droppedData } from '#utils/documents/droppedData.js';
import localize from '#utils/localize.js';
import { actorNumbers } from '#utils/transformation/actorNumbers.js';
import { creatureStats } from '#utils/transformation/creatureStats.js';
import { resolveFormNumbers } from '#utils/transformation/resolveFormNumbers.js';
import { transformationRefusal } from '#utils/transformation/transformationRefusal.js';
import { warnRefusal } from '#utils/transformation/warnRefusal.js';
import {
	DEFAULT_FORM_LOOK,
	FORM_NAMES,
	FORM_NUMBER_ROWS,
	FORM_PARTS,
	type FormLook,
	type FormNumberChoices,
	type FormNumberRow,
	HIGHER_NUMBER_ROWS,
	LOOK_ONLY_NUMBERS,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { formNumberTexts } from './formNumberTexts.js';

const LOOK = 'NIMBLE.transformation.look';
const NUMBERS = 'NIMBLE.transformation.numbers';

/** "Level 5, Medium" */
function infoOf({ levels, system }: TransformableActor, size: string): string {
	return localize('NIMBLE.transformation.info', {
		level: String(levels?.character ?? system.details?.level ?? ''),
		size: localize(`NIMBLE.sizeCategories.${size}`),
	});
}

export function createTransformDialogState(getProps: () => TransformDialogProps) {
	let creature = $state.raw<TransformableActor | null>(getProps().creature ?? null);
	let look = $state<FormLook>({ ...DEFAULT_FORM_LOOK });
	let numbers = $state<FormNumberChoices>({ ...LOOK_ONLY_NUMBERS });
	let advanced = $state(false);

	const actor = $derived(getProps().actor);
	const own = $derived({
		name: actor.name,
		img: actor.img,
		info: infoOf(actor, actor.system.attributes.sizeCategory),
	});

	/** The stored data, as in the Form: a transformed creature shows its Form's look and size. */
	const stored = $derived(creature?.toObject() ?? null);
	const shown = $derived(
		creature && stored
			? {
					name: stored.name,
					img: stored.img ?? undefined,
					info: infoOf(creature, stored.system.attributes.sizeCategory),
				}
			: null,
	);
	const form = $derived(shown?.name ?? localize('NIMBLE.transformation.creature'));

	const stats = $derived(stored ? creatureStats(stored.system) : null);
	/** A row stays Keep when the creature gives no number for it, as a hero gives no armor or saves. */
	const locked = (row: FormNumberRow) => {
		const given: Partial<Record<FormNumberRow, unknown>> | null = stats;
		return given?.[row] === null;
	};
	const choices = $derived(
		Object.fromEntries(
			FORM_NUMBER_ROWS.map((row) => [row, locked(row) ? 'keep' : numbers[row]]),
		) as FormNumberChoices,
	);

	const numberLines = $derived.by((): TransformNumberLine[] => {
		const size = choices.size === 'form' && stored ? stored.system : actor.system;
		const results =
			stats &&
			formNumberTexts(
				resolveFormNumbers(actorNumbers(actor.system), stats, choices),
				size.attributes.sizeCategory,
			);
		return FORM_NUMBER_ROWS.map((row) => ({
			row,
			label: localize(`${NUMBERS}.rows.${row}`),
			keep: choices[row] === 'keep',
			higher: HIGHER_NUMBER_ROWS.includes(row) ? choices[row] === 'higher' : undefined,
			locked: locked(row),
			result: results?.[row] ?? '',
		}));
	});

	const lookLines = $derived.by((): TransformLookLine[] => {
		const names = {
			own: own.name,
			form,
			both: localize(`${LOOK}.both`, { name: own.name, form }),
		};
		const whose = FORM_PARTS.map((value) => ({
			value,
			label: localize(`${LOOK}.of`, { name: names[value] }),
		}));
		return (Object.keys(DEFAULT_FORM_LOOK) as (keyof FormLook)[]).map((part) => ({
			part,
			label: localize(`${LOOK}.${part}`),
			value: look[part],
			options:
				part === 'name' ? FORM_NAMES.map((value) => ({ value, label: names[value] })) : whose,
		}));
	});

	/** Core keeps a window on the screen only when it is placed, not when its content grows. */
	function keepOnScreen(): void {
		void tick().then(() => getProps().dialog.setPosition?.({}));
	}

	async function drop(event: DragEvent): Promise<void> {
		const data = droppedData(event.dataTransfer, 'Actor');
		if (!data) return;
		event.preventDefault();
		event.stopPropagation();
		const found = (await fromUuid(data.uuid as never)) as TransformableActor | null;
		const refusal = transformationRefusal(actor, found);
		if (refusal) {
			warnRefusal(refusal, actor);
			return;
		}
		creature = found;
		keepOnScreen();
	}

	return {
		get title() {
			return localize('NIMBLE.transformation.title', { name: own.name });
		},
		get actor() {
			return own;
		},
		get creature() {
			return shown;
		},
		get disabledReason() {
			return creature ? '' : localize('NIMBLE.transformation.noCreature');
		},
		get advanced() {
			return advanced;
		},
		get look() {
			return lookLines;
		},
		get numbers() {
			return numberLines;
		},
		get numbersHelp() {
			return localize(`${NUMBERS}.help`, { creature: form });
		},
		get resultHeading() {
			return localize(`${NUMBERS}.result`, { creature: form });
		},
		get heroCreatureNote() {
			return FORM_NUMBER_ROWS.some(locked)
				? localize(`${NUMBERS}.heroCreature`, { creature: form })
				: '';
		},
		/** Look only, or Custom when a box differs from it. */
		get preset(): 'lookOnly' | 'custom' {
			return FORM_NUMBER_ROWS.every((row) => choices[row] === LOOK_ONLY_NUMBERS[row])
				? 'lookOnly'
				: 'custom';
		},
		toggleAdvanced() {
			advanced = !advanced;
			keepOnScreen();
		},
		choose(part: keyof FormLook, value: string) {
			look = { ...look, [part]: value };
		},
		/** One box in a row: ticking one unticks the other, and with neither the creature's number is used. */
		tick(row: FormNumberRow, box: 'keep' | 'higher', ticked: boolean) {
			if (locked(row)) return;
			numbers = { ...numbers, [row]: ticked ? box : 'form' };
		},
		drop,
		clear() {
			creature = null;
		},
		cancel() {
			void getProps().dialog.close();
		},
		transform() {
			if (!creature) return;
			void getProps().dialog.submitActivation({
				creature,
				look: $state.snapshot(look),
				numbers: { ...choices },
			});
		},
	};
}
