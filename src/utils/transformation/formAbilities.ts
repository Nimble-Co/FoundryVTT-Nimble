import type { FormAbilities } from '../../models/activeEffect/nimbleEffectChoices.js';
import { formAbilityKindOf } from './formAbilityKind.js';
import { formPartCopies } from './formPartCopies.js';

interface AbilityCost {
	type?: string | null;
	quantity?: number | null;
}

/** An item as a creature stores it. */
export interface AbilitySource {
	_id?: string | null;
	type: string;
	system?: {
		subtype?: string | null;
		parentItemId?: string | null;
		activation?: { cost?: AbilityCost | null } | null;
	} | null;
	effects?: { origin?: string | null }[] | null;
	flags?: Record<string, Record<string, unknown> | undefined> | null;
}

const hasNoCost = (cost: AbilityCost | null | undefined) => !cost?.type || cost.type === 'none';

interface CopyTarget {
	/** The id of the Form's effect. */
	formId: string;
	/** The uuid of the actor that gets the copies. */
	actorUuid: string;
	/** A hero spends actions on an Action with no cost. */
	hero: boolean;
}

/**
 * Copies of the creature's abilities that a Form gives, as parts of that Form. On a hero, an Action with no
 * cost of its own costs the chosen number of actions.
 */
export function formAbilities(
	sources: Iterable<AbilitySource>,
	choices: FormAbilities,
	{ formId, actorUuid, hero }: CopyTarget,
): AbilitySource[] {
	const given = [...sources].filter((source) => {
		const kind = formAbilityKindOf(source);
		return !!kind && choices[kind];
	});
	return formPartCopies(given, { formId, actorUuid }, (system) => {
		const cost = system.activation?.cost;
		if (hero && system.subtype === 'action' && hasNoCost(cost) && choices.actionCost > 0) {
			system.activation = {
				...system.activation,
				cost: { ...cost, type: 'action', quantity: choices.actionCost },
			};
		}
	});
}
