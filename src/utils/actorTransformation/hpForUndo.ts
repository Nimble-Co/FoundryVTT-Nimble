import { type BeforeActorTransformHolder, beforeActorTransformOf } from './beforeActorTransform.js';
import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';

export interface HpForUndo {
	hp: number;
	tempHp: number;
}

/**
 * Call it before damage, with the HP before the damage. The function it gives reads the actor after
 * the damage. An Undo cannot start the Form again, so when the damage ended the Form at 0 HP, it
 * gives the HP and temp HP that the end of the Form gave back.
 */
export function hpForUndo(
	actor: ActorTransformHolder & BeforeActorTransformHolder,
	before: HpForUndo,
): () => HpForUndo {
	const form = currentActorTransform(actor);
	const record = form?.endsAtZero ? beforeActorTransformOf(actor) : null;
	return () => {
		if (!form || record?.formId !== form.effectId) return before;
		if (currentActorTransform(actor)?.effectId === form.effectId) return before;
		return { hp: record.hp ?? before.hp, tempHp: record.tempHp ?? before.tempHp };
	};
}
