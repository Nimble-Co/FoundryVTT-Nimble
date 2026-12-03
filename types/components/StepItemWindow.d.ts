import type { PickListOption } from './PickList.d.ts';

export interface StepItemWindowProps {
	dialog: { submitActivation(id: string): void; close(): void };
	title: string;
	/** The Font Awesome classes of the window's icon and its Use button. */
	icon: string;
	items: PickListOption[];
}
