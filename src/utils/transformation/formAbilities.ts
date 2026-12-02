import { SYSTEM_ID } from '#system';
import {
	FORM_ABILITY_KIND_OF_SUBTYPE,
	type FormAbilities,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { FORM_PART_FLAG } from './formPart.js';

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

/** Only monster abilities come with a Form, never a class, a subclass or an object. */
const kindOf = ({ type, system }: AbilitySource) =>
	type === 'monsterFeature'
		? (FORM_ABILITY_KIND_OF_SUBTYPE[system?.subtype || 'feature'] ?? null)
		: null;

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
 * Copies of the creature's abilities that a Form gives, as parts of that Form. Each copy has a new id.
 * An action keeps its link to the copy of its attack sequence, and an effect its link to the copy of its item.
 */
export function formAbilities(
	sources: Iterable<AbilitySource>,
	choices: FormAbilities,
	{ formId, actorUuid, hero }: CopyTarget,
): AbilitySource[] {
	const given = [...sources].filter((source) => {
		const kind = kindOf(source);
		return !!kind && choices[kind];
	});
	const newIds = new Map(given.map((source) => [source._id ?? '', foundry.utils.randomID()]));
	const origin = (old?: string | null) => {
		const oldId = old?.match(/Item\.([^.]+)$/)?.[1];
		const newId = oldId && newIds.get(oldId);
		return newId ? `${actorUuid}.Item.${newId}` : old;
	};
	return given.map((source) => {
		const copy = structuredClone(source);
		const id = newIds.get(source._id ?? '') as string;
		const system = { ...copy.system };
		system.parentItemId = newIds.get(system.parentItemId ?? '') ?? '';
		const cost = system.activation?.cost;
		if (hero && system.subtype === 'action' && hasNoCost(cost) && choices.actionCost > 0) {
			system.activation = {
				...system.activation,
				cost: { ...cost, type: 'action', quantity: choices.actionCost },
			};
		}
		return {
			...copy,
			_id: id,
			system,
			effects: (copy.effects ?? []).map((effect) => ({ ...effect, origin: origin(effect.origin) })),
			flags: {
				...copy.flags,
				[SYSTEM_ID]: { ...copy.flags?.[SYSTEM_ID], [FORM_PART_FLAG]: formId },
			},
		};
	});
}
