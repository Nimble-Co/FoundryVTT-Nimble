import type { NimbleFeatureItem } from '#documents/item/feature.js';
import type { ClassFeatureIndex } from '#utils/classProgression/getClassFeatures.ts';
import collectOptionPoolCandidates from '#utils/optionSwap/collectOptionPoolCandidates.ts';

/**
 * Loads the selectable sub-item features offered by an option's selection groups.
 *
 * Reuses the pre-built class-feature `index` (rather than re-scanning every pack on each
 * option change) to find the `feature` items whose group is one of `selectionGroups`, and
 * that belong to `classId` or to no class. Subclass features are absent from the index by
 * construction. Owned items are filtered out. Returns the resolved documents,
 * deduplicated by UUID.
 */
export default async function loadOptionSubItems(
	index: ClassFeatureIndex | null,
	classId: string | undefined,
	selectionGroups: readonly string[],
	ownedItemUuids: ReadonlySet<string>,
): Promise<NimbleFeatureItem[]> {
	if (!index || !classId) return [];

	const uuids = collectOptionPoolCandidates(index, [classId, ...selectionGroups], selectionGroups);

	const documents = await Promise.all(uuids.map((uuid) => fromUuid(uuid as `Item.${string}`)));

	const results: NimbleFeatureItem[] = [];
	for (const doc of documents) {
		if (doc) results.push(doc as NimbleFeatureItem);
	}

	return results.filter((item) => !ownedItemUuids.has(item.uuid ?? ''));
}
