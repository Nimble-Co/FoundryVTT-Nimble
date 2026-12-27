import type { ViewOption } from '#view/actorSheets/parts/types.ts';

export interface ViewSwitchProps {
	options: ViewOption[];
	/** the value of the option that is on */
	value?: string;
	/** what the switch changes, for a screen reader: "Group the spells" */
	label: string;
	/** the options that do not fit go on the next line; without it, their labels are cut */
	wrap?: boolean;
	onchange?: (value: string) => void;
}
