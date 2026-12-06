import { getContext, setContext } from 'svelte';

const KEY = 'nimbleStepChips';

/** The steps under this component show as chips, as in an Inline Use. */
export function setStepChips(): void {
	setContext(KEY, true);
}

export function inStepChips(): boolean {
	return getContext<boolean | undefined>(KEY) === true;
}

/** The full words of a chip from its parts, one sentence each, with no doubled full stop. */
export function chipWords(parts: readonly (string | null | undefined)[]): string {
	return parts
		.map((part) => part?.trim().replace(/\.$/, '') ?? '')
		.filter(Boolean)
		.join('. ');
}
