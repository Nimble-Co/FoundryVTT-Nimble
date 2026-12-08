import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';

export interface HpActor extends ActorTransformHolder {
	system: { attributes: { hp?: { max: number } } };
}

/** A Form with its own HP gives the maximum, before the tags and the health states read it. */
export function applyActorTransformMaxHp(actor: HpActor): void {
	const maxHp = currentActorTransform(actor)?.maxHp;
	if (maxHp == null) return;
	const { hp } = actor.system.attributes;
	if (hp) hp.max = maxHp;
}
