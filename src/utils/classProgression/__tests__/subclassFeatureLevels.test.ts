import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	buildRealIndex,
	loadAllFeatureDocs,
	restoreMocks,
} from '../../../../tests/fixtures/classProgression.ts';
import type { FeatureDoc } from '../../../../tests/fixtures/classProgression.types.ts';
import { SUBCLASS_LEVEL } from '../../../view/dialogs/const/levelUpConstants.ts';
import buildSubclassFeatureIndex from '../buildSubclassFeatureIndex.ts';
import getSubclassFeaturesFromIndex from '../getSubclassFeatures.ts';
import planSubclassOptions from '../planSubclassOptions.ts';

/**
 * A hero picks a subclass when leveling to SUBCLASS_LEVEL, then levels to 20. Each level asks
 * the real subclass index for that level's features, as the level-up window does. Every
 * subclass feature in the packs must arrive on the way: auto-granted, offered as a level-up
 * option, or granted by one of those options.
 */

type SubclassFeatureIndex = Awaited<ReturnType<typeof buildSubclassFeatureIndex>>;

const MAX_LEVEL = 20;

const subclassFeatures = loadAllFeatureDocs().filter((feature) => feature.system.subclass);

const subclasses = [
	...new Set(subclassFeatures.map((feature) => `${feature.system.class}/${feature.system.group}`)),
]
	.sort()
	.map((key) => key.split('/') as [string, string]);

const featureId = (uuid: string): string => uuid.split('.').pop() ?? uuid;

/** Ids of the features a level-up option grants. */
function optionGrantIds(feature: FeatureDoc, level: number): string[] {
	return (feature.system.levelUpOptions ?? [])
		.filter((option: { applyAtLevels?: number[] }) => (option.applyAtLevels ?? []).includes(level))
		.flatMap((option: { rules?: { type: string; uuid?: string }[] }) => option.rules ?? [])
		.filter((rule: { type: string; uuid?: string }) => rule.type === 'grantItem' && rule.uuid)
		.map((rule: { uuid?: string }) => featureId(rule.uuid as string));
}

/** Ids of the items a feature's Keep Item rules give while their predicates hold. */
function keptItemIds(feature: FeatureDoc): string[] {
	return (feature.system.rules ?? [])
		.filter((rule: { type: string; uuid?: string }) => rule.type === 'keepItem' && rule.uuid)
		.map((rule: { uuid?: string }) => featureId(rule.uuid as string));
}

/** Ids of the subclass features a hero meets from the subclass pick to level 20, by level. */
async function reachedFeatures(
	index: SubclassFeatureIndex,
	classId: string,
	group: string,
): Promise<Map<string, number>> {
	const reached = new Map<string, number>();
	const owned: FeatureDoc[] = [];

	for (let level = SUBCLASS_LEVEL; level <= MAX_LEVEL; level++) {
		const incoming = (await getSubclassFeaturesFromIndex(
			index,
			classId,
			group,
			level,
		)) as unknown as FeatureDoc[];
		const plan = planSubclassOptions({ incoming, owned, level, optionIds: [], history: [] });

		for (const feature of [...plan.autoGrant, ...plan.optionFeatures]) {
			if (!reached.has(feature._id)) reached.set(feature._id, level);
			for (const id of [...optionGrantIds(feature, level), ...keptItemIds(feature)]) {
				if (!reached.has(id)) reached.set(id, level);
			}
		}
		owned.push(...plan.autoGrant);
	}

	return reached;
}

let index: SubclassFeatureIndex;

beforeAll(async () => {
	await buildRealIndex();
	index = await buildSubclassFeatureIndex();
});

afterAll(() => {
	restoreMocks();
});

describe('subclass features reach a hero who picks the subclass in the level-up', () => {
	it.each(subclasses)('%s / %s', async (classId, group) => {
		const reached = await reachedFeatures(index, classId, group);
		const missed = subclassFeatures
			.filter((feature) => feature.system.class === classId && feature.system.group === group)
			.filter((feature) => !reached.has(feature._id))
			.map((feature) => `${feature.name} (level ${feature.system.gainedAtLevel})`)
			.sort();

		expect(missed).toEqual([]);
	});
});

describe('a feature that a Keep Item rule gives', () => {
	it('is not given by the level-up as well', async () => {
		const kept = new Set(subclassFeatures.flatMap(keptItemIds));
		const byLevel = new Set<string>();
		for (const [classId, group] of subclasses) {
			for (let level = SUBCLASS_LEVEL; level <= MAX_LEVEL; level++) {
				const incoming = (await getSubclassFeaturesFromIndex(
					index,
					classId,
					group,
					level,
				)) as unknown as FeatureDoc[];
				for (const feature of incoming) if (kept.has(feature._id)) byLevel.add(feature.name);
			}
		}

		expect(kept.size).toBeGreaterThan(0);
		expect([...byLevel].sort()).toEqual([]);
	});
});
