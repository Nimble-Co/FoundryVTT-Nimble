import {
	FORM_ABILITY_KIND_OF_SUBTYPE,
	type FormAbilityKind,
} from '../../models/activeEffect/nimbleEffectChoices.js';

/** Only monster abilities come with a Form, never a class, a subclass or an object. */
export function formAbilityKindOf(item: {
	type: string;
	system?: { subtype?: string | null } | null;
}): FormAbilityKind | null {
	if (item.type !== 'monsterFeature') return null;
	return FORM_ABILITY_KIND_OF_SUBTYPE[item.system?.subtype || 'feature'] ?? null;
}
