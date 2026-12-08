import type { MonsterArmorType } from '../../models/activeEffect/nimbleEffectChoices.js';
import {
	type ActorTransformHolder,
	currentActorTransform,
} from '../actorTransformation/currentActorTransform.js';
import { monsterArmorOf } from './monsterArmorOf.js';

export interface ArmoredActor extends ActorTransformHolder {
	system: { attributes: { armor?: unknown } };
}

/**
 * The monster armor that lowers damage: a monster's own, or the creature's that a Form gives a hero.
 * Null for a hero's own armor, which counts only when the hero Defends. Damage, the Defend window,
 * tags and the sheets all read this answer.
 */
export function actorArmorType(actor: ArmoredActor): MonsterArmorType | null {
	const own = monsterArmorOf(actor.system.attributes.armor);
	if (own) return own;
	const form = currentActorTransform(actor);
	return form?.numbers.armor === 'form' ? (form.stats?.armor ?? null) : null;
}
