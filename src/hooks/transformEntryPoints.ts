import type { TransformWindowCreature } from '#types/components/TransformDialog.d.ts';
import { canTransformByHand } from '../utils/transformation/canTransformByHand.js';
import { openTransformWindow } from '../utils/transformation/openTransformWindow.js';
import {
	type ControlledActor,
	transformControl,
} from '../utils/transformation/transformControl.js';

interface SheetMenuEntry {
	label: string;
	icon: string;
	onClick(): void;
}

function addToSheetMenu(sheet: { document: ControlledActor }, entries: SheetMenuEntry[]): void {
	const control = transformControl(sheet.document);
	if (!control) return;
	const { label, icon, run } = control;
	entries.unshift({ label, icon, onClick: () => void run() });
}

function addToTokenHud({ actor }: { actor: ControlledActor | null }, html: HTMLElement): void {
	const control = actor && transformControl(actor);
	if (!control) return;
	const { label, hint, icon, run } = control;
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'control-icon';
	button.setAttribute('aria-label', label);
	button.dataset.tooltip = hint ? `${label}. ${hint}` : label;
	button.innerHTML = `<i class="${icon}" inert></i>`;
	button.addEventListener('click', () => void run());
	html.querySelector('.col.right')?.append(button);
}

async function onDropOnSheet(
	actor: ControlledActor,
	_sheet: object,
	{ type, uuid }: { type?: string; uuid?: string },
): Promise<void> {
	if (type !== 'Actor' || !uuid || !canTransformByHand(actor)) return;
	const creature = (await fromUuid(uuid as never)) as TransformWindowCreature | null;
	await openTransformWindow(actor, creature);
}

/** The three ways to transform by hand. Core calls the two sheet hooks for every actor sheet. */
export function registerTransformEntryPoints(): void {
	const on = (name: string, handler: (...args: never[]) => void) =>
		Hooks.on(name as never, handler as never);
	on('getHeaderControlsActorSheetV2', addToSheetMenu);
	on('renderNimbleTokenHUD', addToTokenHud);
	on('dropActorSheetData', (...drop: Parameters<typeof onDropOnSheet>) => {
		void onDropOnSheet(...drop);
	});
}
