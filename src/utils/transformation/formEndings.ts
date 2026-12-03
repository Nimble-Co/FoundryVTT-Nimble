import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { type FormEventRule, passingRules } from './passingRules.js';

export interface FormEnding {
	rules: FormEventRule[];
	host?: FreeUseHost;
}

/** The delete option that names the card of the moment that ended a Form. */
export const FORM_END_HOST_OPTION = 'nimbleFormEndHost';

const endings = new Map<string, FormEnding>();

/**
 * The rules that an end of a Form reaches, read before its effect and items go, by the id of its
 * effect. The first note of an end stays: the end that a user chose knows its card.
 */
export const formEndings = {
	note(actor: { rules?: readonly FormEventRule[] }, effectId: string, host?: FreeUseHost): void {
		if (!endings.has(effectId)) endings.set(effectId, { rules: passingRules(actor), host });
	},
	/** The card that the options of a delete name for the end of a Form. */
	hostIn(options: unknown): FreeUseHost | undefined {
		return (options as Record<string, FreeUseHost | undefined> | undefined)?.[FORM_END_HOST_OPTION];
	},
	take(effectId: string): FormEnding | null {
		const ending = endings.get(effectId) ?? null;
		endings.delete(effectId);
		return ending;
	},
};
