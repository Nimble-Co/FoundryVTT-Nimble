import type { Snippet } from 'svelte';

export interface RollWindowProps {
	/** the head of the window: the name of the thing that you roll */
	title: string;
	img?: string;
	icon?: string;
	rollLabel: string;
	rollIcon?: string;
	/** Why Roll is off. Empty when it is on. */
	rollDisabledReason?: string;
	/** a line above the fields that says why the window opened */
	lead?: string;
	/** the Font Awesome classes of an icon before the lead line */
	leadIcon?: string;
	/** a line under the fields */
	note?: string;
	/** the words on Cancel, when the close is a choice such as "Let it happen" */
	cancelLabel?: string;
	onroll: () => void;
	/** closes the window; nothing is spent */
	oncancel: () => void;
	children: Snippet;
}

export interface RollModifierFieldsProps {
	situationalModifiers: string;
	primaryDieValue: number | undefined | null;
	primaryDieModifier: number | undefined | null;
}

export interface RollModeFieldProps {
	value: number;
	/** which attack of the turn this is, when the roll starts with Rushed Attack disadvantage */
	rushedAttack?: number;
}
