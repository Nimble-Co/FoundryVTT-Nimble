import type { PickListOption } from './PickList.d.ts';

export interface StepItemWindowProps {
	dialog: { submitActivation(id: string): void; close(): void };
	title: string;
	items: PickListOption[];
}
