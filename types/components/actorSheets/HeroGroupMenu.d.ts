import type { ViewOption } from '#view/actorSheets/parts/types.ts';

export interface HeroGroupMenuProps {
	options: ViewOption[];
	/** the value of the option that is on */
	value: string;
	/** what the menu chooses, for a screen reader: "Groups of actions" */
	label: string;
	/** the word before the name on the button: "Show" */
	show: string;
	onchange: (value: string) => void;
}
