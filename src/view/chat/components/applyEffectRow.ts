import type { ApplyEffectNode, ApplyEffectSource } from '#types/effectTree.js';
import type { AppliedEffect } from '#utils/actor/applyEffectToActor.js';
import { docLink, type LinkedPart, linkedParts } from '#utils/documents/docLink.js';
import {
	CARD_SELF_READER,
	CARD_TARGETS_READER,
	describeLastsUntil,
	type Format,
	type Localize,
} from '#utils/lastsUntil/describeLastsUntil.js';
import { type StepButton, stepButton } from './stepButton.js';

const WORDS = 'NIMBLE.chat.applyEffect';

export interface ApplyEffectRowInput {
	node: Pick<ApplyEffectNode, 'recipient'> & { parentContext?: string | null };
	/** Feature Effects on: a step for each creature that fails or saves goes on by itself */
	saversApplyThemselves?: boolean;
	/** null: the item no longer has the effect */
	source: ApplyEffectSource | null;
	applied: readonly AppliedEffect[] | undefined;
	/** the user rolled the card, or is a GM */
	canApply: boolean;
	/** the card has targets; a card for "you" has its user */
	hasRecipient: boolean;
	/** the card has targets, but all are larger than the step allows */
	targetsTooLarge?: boolean;
	localize: Localize;
	format: Format;
}

export interface ApplyEffectRowView {
	name: string;
	/** the effect on its item, which the name opens; none for a condition */
	uuid?: string | null;
	img: string;
	lasts: string;
	/** after the click: "On Goblin, Kobold", "On Tessa, now an Owl" for a Form, and "Raging stays on Hero" for a holder that kept it */
	appliedLines: (string | LinkedPart[])[];
	button: StepButton | null;
	/** a line in place of the button */
	note: string | null;
}

export function applyEffectRow(input: ApplyEffectRowInput): ApplyEffectRowView {
	const { localize, format, source } = input;
	if (!source) {
		return {
			name: localize(`${WORDS}.missingName`),
			img: 'icons/svg/hazard.svg',
			lasts: '',
			appliedLines: [],
			button: null,
			note: localize(`${WORDS}.missing`),
		};
	}
	const self = input.node.recipient === 'self';
	const lasts = describeLastsUntil({
		moments: source.lastsUntil,
		usedUp: source.usedUp ?? null,
		escape: source.escape,
		reader: self ? CARD_SELF_READER : CARD_TARGETS_READER,
		localize,
		format,
	});
	const applied = input.applied ?? [];
	const nameOf = (entry: AppliedEffect) =>
		entry.actorName && (entry.stacks ?? 1) > 1
			? format(`${WORDS}.withStacks`, { name: entry.actorName, count: String(entry.stacks) })
			: entry.actorName;
	const namesOf = (entries: readonly AppliedEffect[]) =>
		entries.map(nameOf).filter(Boolean).join(', ');
	const forms = Map.groupBy(
		applied.filter((entry) => !entry.stays),
		(entry) => entry.form ?? '',
	);
	const onLines = [...forms].flatMap(([form, entries]) => {
		const names = namesOf(entries);
		if (!names) return [];
		if (!form) return [format(`${WORDS}.on`, { names })];
		const an = localize(`${WORDS}.nowAnFirstLetters`).includes(form.charAt(0).toLowerCase());
		const article = an ? 'nowAn' : 'nowA';
		return [format(`${WORDS}.${article}`, { names, form })];
	});
	const stays = namesOf(applied.filter((entry) => entry.stays));
	if (onLines.length || stays) {
		return {
			name: source.name,
			uuid: source.uuid ?? null,
			img: source.img,
			lasts,
			appliedLines: [
				...onLines,
				...(stays
					? [
							linkedParts(`${WORDS}.stays`, {
								name: docLink(source.name, source.uuid),
								holder: stays,
							}),
						]
					: []),
			],
			button: null,
			note: null,
		};
	}
	const branch = input.node.parentContext;
	const underASave = branch === 'failedSave' || branch === 'passedSave';
	if (input.node.recipient === 'savers' && input.saversApplyThemselves && underASave) {
		const passed = branch === 'passedSave';
		return {
			name: source.name,
			uuid: source.uuid ?? null,
			img: source.img,
			lasts,
			appliedLines: [],
			button: null,
			note: localize(`${WORDS}.${passed ? 'goesOnSavers' : 'goesOnFailers'}`),
		};
	}
	return {
		name: source.name,
		uuid: source.uuid ?? null,
		img: source.img,
		lasts,
		appliedLines: [],
		button: stepButton({ ...input, recipient: input.node.recipient }),
		note: null,
	};
}
