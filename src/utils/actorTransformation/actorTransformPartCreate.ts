import { SYSTEM_ID } from '#system';

/**
 * The create options of the parts of a Form that the module makes. Only such a create keeps the link to
 * the Form, and it never stacks or grants items.
 */
export const ACTOR_TRANSFORM_PART_CREATE = {
	keepId: true,
	[SYSTEM_ID]: { actorTransformPart: true },
} as const;

type ScopedOptions = Record<string, { actorTransformPart?: unknown } | undefined>;

/** The item is made as a part of a Form, by the module. */
export function isActorTransformPartCreate(options: unknown): boolean {
	return (options as ScopedOptions | null)?.[SYSTEM_ID]?.actorTransformPart === true;
}
