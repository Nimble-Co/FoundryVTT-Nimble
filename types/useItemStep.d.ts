import type { FormHolder } from '../src/utils/transformation/currentForm.ts';

/** An item of the actor that a Use an Item step can use. */
export interface StepItem {
	id: string;
	uuid: string;
	name: string;
	img?: string | null;
	type: string;
	system?: { identifier?: string };
}

/** The item whose Use an Item step it is. */
export interface StepSource {
	uuid: string;
	name: string;
	actor: (FormHolder & { items?: Iterable<StepItem> }) | null;
}
