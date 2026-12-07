interface SizedCreature {
	system?: { attributes?: { sizeCategory?: string | null } } | null;
}

/** The creature's current size, also in a Form. */
function sizeOf(creature: SizedCreature | null | undefined): string | null {
	return creature?.system?.attributes?.sizeCategory ?? null;
}

/** Whether `size` is larger than `largest`, in the order of the sizes. An unknown size is not. */
function isLargerThan(size: string | null, largest: string | null): boolean {
	const order = Object.keys(CONFIG.NIMBLE?.sizeCategories ?? {});
	const rank = size ? order.indexOf(size) : -1;
	const limit = largest ? order.indexOf(largest) : -1;
	return rank >= 0 && limit >= 0 && rank > limit;
}

export { isLargerThan, type SizedCreature, sizeOf };
