import { vi } from 'vitest';

/** Stubs what a rule card or schema field render needs: no UUID lookups, and a real node for each rich-text editor. */
export function stubSchemaFieldRenderGlobals(): void {
	vi.stubGlobal('fromUuidSync', () => null);
	const create = foundry.applications.elements.HTMLProseMirrorElement
		.create as unknown as ReturnType<typeof vi.fn>;
	create.mockImplementation(() => document.createElement('div'));
}
