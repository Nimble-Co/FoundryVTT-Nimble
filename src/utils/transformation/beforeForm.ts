import { SYSTEM_ID } from '#system';

/** The flag on the actor that holds what goes back at the end of its Form. */
export const BEFORE_FORM_FLAG = 'beforeForm';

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
export interface BeforeForm {
	/** The id of the Form's effect. */
	formId: string;
	hp?: number;
	tempHp?: number;
	wounds?: number;
	pools?: PoolFaces[];
}

export interface BeforeFormHolder {
	flags?: object | null;
}

/** What goes back at the end of the actor's Form, or null. */
export function beforeFormOf({ flags }: BeforeFormHolder): BeforeForm | null {
	const scope = (flags as Record<string, Record<string, unknown> | undefined> | null | undefined)?.[
		SYSTEM_ID
	];
	const stored = scope?.[BEFORE_FORM_FLAG] as BeforeForm | null | undefined;
	return stored?.formId ? stored : null;
}
