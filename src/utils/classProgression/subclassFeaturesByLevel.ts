import type { NimbleFeatureItem } from '#documents/item/feature.js';
import { SUBCLASS_LEVEL } from '#view/dialogs/const/levelUpConstants.ts';
import buildSubclassFeatureIndex from './buildSubclassFeatureIndex.ts';
import getSubclassFeaturesFromIndex from './getSubclassFeatures.ts';
import planSubclassOptions, { type ChoiceFeature } from './planSubclassOptions.ts';
import subclassFeatureGroup from './subclassFeatureGroup.ts';

/**
 * The subclass features each level from the subclass level to `classLevel` gives without a
 * choice, as the level-up gives them. A feature whose compendium source is in `ownedUuids` is
 * left out. A feature with a level-up option is a choice, so it is left out too.
 */
export default async function subclassFeaturesByLevel(input: {
	classIdentifier: string;
	subclassName: string;
	classLevel: number;
	owned: readonly ChoiceFeature[];
	ownedUuids: ReadonlySet<string>;
}): Promise<Map<number, NimbleFeatureItem[]>> {
	const byLevel = new Map<number, NimbleFeatureItem[]>();
	if (input.classLevel < SUBCLASS_LEVEL) return byLevel;

	const index = await buildSubclassFeatureIndex();
	const group = subclassFeatureGroup(input.subclassName);
	const owned: ChoiceFeature[] = [...input.owned];
	const given = new Set(input.ownedUuids);

	for (let level = SUBCLASS_LEVEL; level <= input.classLevel; level++) {
		const incoming = await getSubclassFeaturesFromIndex(index, input.classIdentifier, group, level);
		const plan = planSubclassOptions({ incoming, owned, level, optionIds: [], history: [] });
		const features = plan.autoGrant.filter((feature) => !given.has(feature.uuid ?? ''));
		for (const feature of features) given.add(feature.uuid ?? '');
		owned.push(...features);
		if (features.length) byLevel.set(level, features);
	}

	return byLevel;
}
