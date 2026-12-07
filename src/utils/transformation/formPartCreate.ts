import { SYSTEM_ID } from '#system';

/**
 * The create options of the parts of a Form that the module makes. Only such a create keeps the link to
 * the Form, and it never stacks or grants items.
 */
export const FORM_PART_CREATE = { keepId: true, [SYSTEM_ID]: { formPart: true } } as const;

type ScopedOptions = Record<string, { formPart?: unknown } | undefined>;

/** The item is made as a part of a Form, by the module. */
export function isFormPartCreate(options: unknown): boolean {
	return (options as ScopedOptions | null)?.[SYSTEM_ID]?.formPart === true;
}
