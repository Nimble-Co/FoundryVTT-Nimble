import { SYSTEM_ID } from '#system';

/** The flag that links an item or an effect to the effect of its Form, by id. */
export const ACTOR_TRANSFORM_PART_FLAG = 'form';

/** The update path of that flag. */
export const ACTOR_TRANSFORM_PART_PATH = `flags.${SYSTEM_ID}.${ACTOR_TRANSFORM_PART_FLAG}`;

export interface ActorTransformPart {
	id: string | null;
	flags?: Record<string, Record<string, unknown> | undefined>;
}

/** The id of the Form's effect that this item or effect is a part of, or null. */
export function actorTransformIdOf({ flags }: Pick<ActorTransformPart, 'flags'>): string | null {
	const id = flags?.[SYSTEM_ID]?.[ACTOR_TRANSFORM_PART_FLAG];
	return typeof id === 'string' ? id : null;
}
