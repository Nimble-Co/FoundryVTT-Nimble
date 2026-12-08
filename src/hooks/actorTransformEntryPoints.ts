import type { TransformableActor } from '#types/actorTransformation.d.ts';
import {
	actorTransformControl,
	type ControlledActor,
} from '../utils/actorTransformation/actorTransformControl.js';
import { canActorTransformByHand } from '../utils/actorTransformation/canActorTransformByHand.js';
import { openActorTransformWindow } from '../utils/actorTransformation/openActorTransformWindow.js';

interface SheetMenuEntry {
	label: string;
	icon: string;
	onClick(): void;
}

function addToSheetMenu(sheet: { document: ControlledActor }, entries: SheetMenuEntry[]): void {
	const control = actorTransformControl(sheet.document);
	if (!control) return;
	const { label, icon, run } = control;
	entries.unshift({ label, icon, onClick: () => void run() });
}

function addToTokenHud({ actor }: { actor: ControlledActor | null }, html: HTMLElement): void {
	const control = actor && actorTransformControl(actor);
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
	if (type !== 'Actor' || !uuid || !canActorTransformByHand(actor)) return;
	const creature = (await fromUuid(uuid as never)) as TransformableActor | null;
	await openActorTransformWindow(actor, creature);
}

/** The three ways to transform by hand. Core calls the two sheet hooks for every actor sheet. */
export function registerActorTransformEntryPoints(): void {
	const on = (name: string, handler: (...args: never[]) => void) =>
		Hooks.on(name as never, handler as never);
	on('getHeaderControlsActorSheetV2', addToSheetMenu);
	on('renderNimbleTokenHUD', addToTokenHud);
	on('dropActorSheetData', (...drop: Parameters<typeof onDropOnSheet>) => {
		void onDropOnSheet(...drop);
	});
}
