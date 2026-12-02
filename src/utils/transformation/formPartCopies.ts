import { SYSTEM_ID } from '#system';
import type { AbilitySource } from './formAbilities.js';
import { FORM_PART_FLAG } from './formPart.js';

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
export function formPartCopies(
	sources: readonly AbilitySource[],
	{ formId, actorUuid }: CopyTarget,
	adjust: (system: NonNullable<AbilitySource['system']>) => void = () => {},
): AbilitySource[] {
	const newIds = new Map(sources.map((source) => [source._id ?? '', foundry.utils.randomID()]));
	const origin = (old?: string | null) => {
		const oldId = old?.match(/Item\.([^.]+)$/)?.[1];
		const newId = oldId && newIds.get(oldId);
		return newId ? `${actorUuid}.Item.${newId}` : old;
	};
	return sources.map((source) => {
		const copy = structuredClone(source);
		const system = { ...copy.system };
		system.parentItemId = newIds.get(system.parentItemId ?? '') ?? '';
		adjust(system);
		return {
			...copy,
			_id: newIds.get(source._id ?? '') as string,
			system,
			effects: (copy.effects ?? []).map((effect) => ({ ...effect, origin: origin(effect.origin) })),
			flags: {
				...copy.flags,
				[SYSTEM_ID]: { ...copy.flags?.[SYSTEM_ID], [FORM_PART_FLAG]: formId },
			},
		};
	});
}
