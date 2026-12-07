import { describe, expect, it } from 'vitest';
import { NimbleMonsterFeatureItem } from '../monsterFeature.js';

async function cardOf(targets: { attackType: string; distance?: number }) {
	const feature = {
		type: 'monsterFeature',
		name: 'Sting',
		system: { description: '', activation: { showDescription: false, targets } },
	};
	const data = await NimbleMonsterFeatureItem.prototype.prepareChatCardData.call(
		feature as never,
		{},
	);
	return data.system as { attackType: string; attackDistance: number };
}

describe('the card of a monster ability', () => {
	it('keeps Reach 0', async () => {
		expect(await cardOf({ attackType: 'reach', distance: 0 })).toMatchObject({
			attackType: 'reach',
			attackDistance: 0,
		});
	});

	it('keeps another reach, and gives 1 when there is none', async () => {
		expect((await cardOf({ attackType: 'reach', distance: 3 })).attackDistance).toBe(3);
		expect((await cardOf({ attackType: '' })).attackDistance).toBe(1);
	});
});
