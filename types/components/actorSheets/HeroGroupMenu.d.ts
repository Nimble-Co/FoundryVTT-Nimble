import type { ViewOption } from '#view/actorSheets/parts/types.ts';

export interface HeroGroupMenuProps {
	options: ViewOption[];
	/** the value of the option that is on */
	value: string;
	/** what the menu chooses, for a screen reader: "Groups of actions" */
	label: string;
	onchange: (value: string) => void;
}
