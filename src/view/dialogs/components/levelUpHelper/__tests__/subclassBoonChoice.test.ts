import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SubclassFeatureIndex } from '#types/subclassFeatures.d.ts';
import buildSubclassFeatureIndex from '#utils/classProgression/buildSubclassFeatureIndex.ts';
import type { ClassFeatureIndex } from '#utils/classProgression/getClassFeatures.ts';
import getSubclassFeaturesFromIndex from '#utils/classProgression/getSubclassFeatures.ts';
import planSubclassOptions from '#utils/classProgression/planSubclassOptions.ts';
import isLevelUpOptionApplicable from '#utils/optionSwap/isLevelUpOptionApplicable.ts';
import {
	buildRealIndex,
	loadAllFeatureDocs,
	restoreMocks,
} from '../../../../../../tests/fixtures/classProgression.ts';
import loadOptionSubItems from '../LevelUpFeatureOptionPicker.utils.ts';

/** The level up to 15 of a Stormshifter, on the real compendium data. */

let index: ClassFeatureIndex;
let subclassIndex: SubclassFeatureIndex;

beforeAll(async () => {
	index = await buildRealIndex();
	subclassIndex = await buildSubclassFeatureIndex();
});

afterAll(() => {
	restoreMocks();
});

const boons = () =>
	loadAllFeatureDocs()
		.filter((feature) => feature.system.group === 'chimeric-boon')
		.map((feature) => feature.uuid);

async function levelUpTo15(subclass: string) {
	const incoming = await getSubclassFeaturesFromIndex(subclassIndex, 'stormshifter', subclass, 15);
	return planSubclassOptions({ incoming, owned: [], level: 15, optionIds: [], history: [] });
}

describe('a Stormshifter level up to 15', () => {
	it('gives a Circle of Fang & Claw hero the choice of 2 Chimeric Boons the hero does not know', async () => {
		const plan = await levelUpTo15('circle-of-fang-and-claw');

		expect(plan.optionFeatures.map((feature) => feature.name)).toEqual(['Master of Forms (2)']);
		const [option] = (plan.optionFeatures[0].system.levelUpOptions ?? []).filter((candidate) =>
			isLevelUpOptionApplicable(candidate, 15),
		);
		expect(option).toMatchObject({ selectionGroups: ['chimeric-boon'], selectionCount: 2 });

		const known = new Set(boons().slice(0, 4));
		const offered = await loadOptionSubItems(index, 'stormshifter', option.selectionGroups, known);
		expect(offered.map((feature) => feature.uuid).sort()).toEqual(boons().slice(4).sort());
	});

	it('gives a Circle of Sky & Storm hero no boon choice', async () => {
		const plan = await levelUpTo15('circle-of-sky-and-storm');

		expect(plan.optionFeatures).toEqual([]);
	});
});
