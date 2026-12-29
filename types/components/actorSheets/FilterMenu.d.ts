import type { ViewOption } from '#view/actorSheets/parts/types.ts';

export interface FilterMenuProps {
	options: ViewOption[];
	/** the value of the option that is on */
	value: string;
	/** the name of the menu, for a screen reader: "Groups of actions" */
	label: string;
	/** the word before the name on the button: "Show" */
	prefix: string;
	/** the menu hides something: the button is highlighted */
	filtered: boolean;
	onchange: (value: string) => void;
}
