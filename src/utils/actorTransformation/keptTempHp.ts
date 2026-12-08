import { beforeActorTransformOf } from './beforeActorTransform.js';
import type { ActorTransformEffect, CurrentActorTransform } from './currentActorTransform.js';
import type { ValuedActor } from './valuesBeforeActorTransform.js';

export interface KeptTempHp {
	/** The linked temp HP that stay, linked to the next Form. */
	amount: number;
	/** The temp HP from before the first Form, when they go back at its end. */
	before: number | undefined;
}

/**
 * What stays of the temp HP linked to the current Form when the creature changes form: what is left
 * of them, and no more. Null when the current Form does not keep them.
 */
export function keptTempHp(
	actor: ValuedActor & { effects: Iterable<ActorTransformEffect>; flags?: object | null },
	current: CurrentActorTransform | null,
): KeptTempHp | null {
	if (!current?.keepTempHpOnChange) return null;
	const effect = [...actor.effects].find(({ id }) => id === current.effectId);
	const given = Number((effect?.system as { tempHp?: number | null } | undefined)?.tempHp);
	const temp = Number(actor.toObject().system.attributes.hp?.temp ?? 0);
	return {
		amount: given > 0 && temp > 0 ? Math.min(given, temp) : 0,
		before: beforeActorTransformOf(actor)?.tempHp,
	};
}
