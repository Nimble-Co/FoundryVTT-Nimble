import {
	ACTOR_TRANSFORM_ABILITY_KIND_OF_SUBTYPE,
	type ActorTransformAbilityKind,
} from '../../models/activeEffect/nimbleEffectChoices.js';

/** Only monster abilities come with a Form, never a class, a subclass or an object. */
export function actorTransformAbilityKindOf(item: {
	type: string;
	system?: { subtype?: string | null } | null;
}): ActorTransformAbilityKind | null {
	if (item.type !== 'monsterFeature') return null;
	return ACTOR_TRANSFORM_ABILITY_KIND_OF_SUBTYPE[item.system?.subtype || 'feature'] ?? null;
}
