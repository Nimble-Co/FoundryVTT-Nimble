import { SYSTEM_ID } from '#system';
import { ACTOR_TRANSFORM_PART_FLAG } from './actorTransformPart.js';

export interface AbilityCost {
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

interface CopyTarget {
	/** The id of the Form's effect. */
	formId: string;
	/** The uuid of the actor that gets the copies. */
	actorUuid: string;
}

/**
 * Copies of items as parts of a Form, each with a new id. An action keeps its link to the copy of its
 * attack sequence, and an effect its link to the copy of its item. `adjust` changes the system data of each copy.
 */
export function actorTransformPartCopies(
	sources: readonly AbilitySource[],
	{ formId, actorUuid }: CopyTarget,
	adjust: (system: NonNullable<AbilitySource['system']>) => void = () => {},
): AbilitySource[] {
	const copyIds = sources.map(() => foundry.utils.randomID());
	const newIds = new Map(
		sources.flatMap(({ _id }, at) => (_id ? [[_id, copyIds[at] as string] as const] : [])),
	);
	const origin = (old?: string | null) => {
		const oldId = old?.match(/Item\.([^.]+)$/)?.[1];
		const newId = oldId && newIds.get(oldId);
		return newId ? `${actorUuid}.Item.${newId}` : old;
	};
	return sources.map((source, at) => {
		const copy = structuredClone(source);
		const system = { ...copy.system };
		system.parentItemId = newIds.get(system.parentItemId ?? '') ?? '';
		adjust(system);
		return {
			...copy,
			_id: copyIds[at] as string,
			system,
			effects: (copy.effects ?? []).map((effect) => ({ ...effect, origin: origin(effect.origin) })),
			flags: {
				...copy.flags,
				[SYSTEM_ID]: { ...copy.flags?.[SYSTEM_ID], [ACTOR_TRANSFORM_PART_FLAG]: formId },
			},
		};
	});
}
