import { flushSync } from 'svelte';

/** Clicks each closed "Done (N)" fold of an Events part, so its lines show. */
export function openDoneLines(container: ParentNode = document): void {
	for (const button of container.querySelectorAll<HTMLButtonElement>(
		'.nimble-card-events__more[aria-expanded="false"]',
	)) {
		flushSync(() => button.click());
	}
}
