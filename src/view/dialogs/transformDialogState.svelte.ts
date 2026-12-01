import { tick } from 'svelte';
import type {
	TransformDialogProps,
	TransformLookLine,
} from '#types/components/TransformDialog.d.ts';
import type { TransformableActor } from '#types/transformation.d.ts';
import { droppedData } from '#utils/documents/droppedData.js';
import localize from '#utils/localize.js';
import { transformationRefusal } from '#utils/transformation/transformationRefusal.js';
import { warnRefusal } from '#utils/transformation/warnRefusal.js';
import {
	DEFAULT_FORM_LOOK,
	FORM_NAMES,
	FORM_PARTS,
	type FormLook,
} from '../../models/activeEffect/nimbleEffectChoices.js';

const LOOK = 'NIMBLE.transformation.look';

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
	let advanced = $state(false);

	const actor = $derived(getProps().actor);
	const own = $derived({
		name: actor.name,
		img: actor.img,
		info: infoOf(actor, actor.system.attributes.sizeCategory),
	});

	/** The stored data, as in the Form: a transformed creature shows its Form's look and size. */
	const shown = $derived.by(() => {
		if (!creature) return null;
		const { name, img, system } = creature.toObject();
		return {
			name,
			img: img ?? undefined,
			info: infoOf(creature, system.attributes.sizeCategory),
		};
	});

	const lookLines = $derived.by((): TransformLookLine[] => {
		const form = shown?.name ?? localize('NIMBLE.transformation.creature');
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
		toggleAdvanced() {
			advanced = !advanced;
			keepOnScreen();
		},
		choose(part: keyof FormLook, value: string) {
			look = { ...look, [part]: value };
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
			void getProps().dialog.submitActivation({ creature, look: $state.snapshot(look) });
		},
	};
}
