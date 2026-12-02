/**
 * A pool rule of an Unusable item: it still shapes its pool, so no maximum or die size changes in a Form,
 * but it adds no refills. The rule itself is not changed.
 */
export function withoutRefills<Modifier extends object>(modifier: Modifier): Modifier {
	return Object.assign(Object.create(modifier) as Modifier, { addRefills: [] });
}
