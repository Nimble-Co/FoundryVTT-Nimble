import { SYSTEM_ID } from '#system';

/** The flag on the actor that holds what goes back at the end of its Form. */
export const BEFORE_ACTOR_TRANSFORM_FLAG = 'beforeForm';

/** The faces of a dice pool at the start. `item` is null for a pool of the actor. */
export interface PoolFaces {
	item: string | null;
	id: string;
	faces: number[];
}

/**
 * The values from before the Form that go back at its end. A value that keeps its current value is
 * not here. It stays on the actor, because the Form's effect can be the first thing that goes.
 */
export interface BeforeActorTransform {
	formId: string;
	hp?: number;
	tempHp?: number;
	wounds?: number;
	pools?: PoolFaces[];
}

export interface BeforeActorTransformHolder {
	flags?: object | null;
}

/** What goes back at the end of the actor's Form, or null. */
export function beforeActorTransformOf({
	flags,
}: BeforeActorTransformHolder): BeforeActorTransform | null {
	const stored = foundry.utils.getProperty(
		flags ?? {},
		`${SYSTEM_ID}.${BEFORE_ACTOR_TRANSFORM_FLAG}`,
	) as BeforeActorTransform | null | undefined;
	return stored?.formId ? stored : null;
}
