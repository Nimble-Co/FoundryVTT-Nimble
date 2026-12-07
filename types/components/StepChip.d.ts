export interface StepChipProps {
	/** The full words: the tooltip and the screen reader label. */
	label: string;
	/** The short word on the chip. */
	text: string;
	img?: string | null;
	/** The classes of a Font Awesome icon. */
	icon?: string | null;
	value?: string | number | null;
	/** The dice of the value, as the roll tooltip. */
	valueTooltip?: string | null;
	/** Opens the details of the value under the chips. */
	onValue?: (() => void) | null;
	valueOpen?: boolean;
	valueLabel?: string;
	done?: boolean;
	disabled?: boolean;
	busy?: boolean;
	onclick?: (() => unknown) | null;
	/** The undo of a done step, at the end of the chip. */
	undo?: { label: string; onclick: () => unknown } | null;
}
