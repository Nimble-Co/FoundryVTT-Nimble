/**
 * A count is shown and edited on every object that is not a container.
 * Only these sizes fold into an item of the same name already carried.
 * A slot-sized object stays its own row.
 */
export const OBJECT_SIZE_TYPES_WITH_QUANTITY: ReadonlySet<string> = new Set([
	'stackable',
	'smallSized',
]);

/**
 * Missing or blank counts as 1. A stored 0 stays 0.
 * Anything that is not a number counts as 1.
 */
export function quantityOf(raw: unknown): number {
	if (raw == null || raw === '') return 1;
	const value = Math.floor(Number(raw));
	if (!Number.isFinite(value)) return 1;
	return value > 0 ? value : 0;
}

/** Stackable and small objects of the same name fold into one row. */
export function mergesByName(objectSizeType: unknown): boolean {
	return OBJECT_SIZE_TYPES_WITH_QUANTITY.has(String(objectSizeType ?? ''));
}
