import { SYSTEM_ID } from '#system';

/** The key of the option under the system's scope. */
export const PREPARED_MAX_HP_KEY = 'preparedMaxHp';

/**
 * The update option of a write after which the prepared maximum HP can differ, as at the start or the
 * end of a Form. Bloodied, Dying and Last Stand then follow, also with no change of the stored HP.
 * Each write gets its own object, because the update adds to it.
 */
export function preparedMaxHpOption(): Record<string, unknown> {
	return { [SYSTEM_ID]: { [PREPARED_MAX_HP_KEY]: true } };
}
