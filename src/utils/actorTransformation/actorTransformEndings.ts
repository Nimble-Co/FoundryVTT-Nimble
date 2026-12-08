import type { FreeUseHost } from '#types/cardEvent.d.ts';
import { type ActorTransformEventRule, passingRules } from './passingRules.js';

export interface ActorTransformEnding {
	rules: ActorTransformEventRule[];
	host?: FreeUseHost;
}

/** The delete option that names the card of the moment that ended a Form. */
export const ACTOR_TRANSFORM_END_HOST_OPTION = 'nimbleActorTransformEndHost';

const endings = new Map<string, ActorTransformEnding>();

/**
 * The rules that an end of a Form reaches, read before its effect and items go, by the id of its
 * effect. The first note of an end stays: the end that a user chose knows its card.
 */
export const actorTransformEndings = {
	note(
		actor: { rules?: readonly ActorTransformEventRule[] },
		effectId: string,
		host?: FreeUseHost,
	): void {
		if (!endings.has(effectId)) endings.set(effectId, { rules: passingRules(actor), host });
	},
	/** The card that the options of a delete name for the end of a Form. */
	hostIn(options: unknown): FreeUseHost | undefined {
		return (options as Record<string, FreeUseHost | undefined> | undefined)?.[
			ACTOR_TRANSFORM_END_HOST_OPTION
		];
	},
	take(effectId: string): ActorTransformEnding | null {
		const ending = endings.get(effectId) ?? null;
		endings.delete(effectId);
		return ending;
	},
};
