import type { CardEvent } from '#types/cardEvent.d.ts';

/** Whether the Inline Use with this id still waits for its first click. */
export type UseWaits = (useId: string) => boolean;

const CLICK_STATES = new Set(['waiting', 'using']);

/** Whether a line waits for a click: its action asks for one, or the use it heads waits. */
export function lineWaits(event: CardEvent, useWaits: UseWaits): boolean {
	if (event.useId && useWaits(event.useId)) return true;
	const action = event.action as
		| { kind: string; state?: string; saveMessageId?: string; offers?: { state?: string }[] }
		| undefined;
	if (!action) return false;
	if (action.kind === 'movementOffer') return (action.offers ?? []).some((o) => o.state === 'open');
	if (action.kind === 'saveRequest') return action.state === 'waiting' && !action.saveMessageId;
	return !!action.state && CLICK_STATES.has(action.state);
}

/** The lines that wait for a click, and the others, each in their order. */
export function splitByWaiting(
	events: readonly CardEvent[],
	useWaits: UseWaits,
): { waiting: CardEvent[]; done: CardEvent[] } {
	const waiting: CardEvent[] = [];
	const done: CardEvent[] = [];
	for (const event of events) (lineWaits(event, useWaits) ? waiting : done).push(event);
	return { waiting, done };
}
