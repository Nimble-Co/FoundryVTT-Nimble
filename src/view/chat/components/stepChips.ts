import { getContext, setContext } from 'svelte';

const KEY = 'nimbleStepChips';

/** The steps under this component show as chips, as in an Inline Use. */
export function setStepChips(): void {
	setContext(KEY, true);
}

export function inStepChips(): boolean {
	return getContext<boolean | undefined>(KEY) === true;
}
