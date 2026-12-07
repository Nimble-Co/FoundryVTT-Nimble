import { describe, expect, it, vi } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { prepareStepUses } from '../prepareStepUses.js';

const step = {
	id: 'use',
	type: 'useItem',
	items: [{ identifier: 'beast', name: 'Beast', img: null, uuid: null }],
	when: 'beforeCard',
	text: '',
	freeOf: [],
	noTempHp: false,
	parentContext: null,
	parentNode: null,
};

function stormWake(actionCostChanges: Array<{ delta: number; minimum: number }>) {
	const beast = {
		id: 'beast',
		uuid: 'Item.beast',
		name: 'Beast',
		type: 'feature',
		system: { identifier: 'beast', activation: { cost: { type: 'action', quantity: 2 } } },
	};
	const actor = {
		effects: [],
		rules: [],
		items: [beast],
		prepareItemUse: vi.fn(async () => ({ finish: async () => null, actionCostChanges })),
	};
	const effects = [step] as unknown as EffectNode[];
	return { uuid: 'Item.storm', name: 'Storm Wake', actor, system: { activation: { effects } } };
}

describe('prepareStepUses', () => {
	it("adds the second item's actions after the options chosen in its window", async () => {
		expect((await prepareStepUses(stormWake([])))?.actions).toBe(2);
		expect((await prepareStepUses(stormWake([{ delta: -1, minimum: 0 }])))?.actions).toBe(1);
	});

	it('puts the use of a step on the host card of an Inline Use, else in the lines of its use', async () => {
		const hostOf = async (free?: object) => {
			const source = stormWake([]);
			await prepareStepUses(source, free ? { free } : {});
			const [, options] = vi.mocked(source.actor.prepareItemUse).mock.calls[0] as unknown as [
				string,
				{ free: { host: unknown } },
			];
			return options.free.host;
		};

		expect(await hostOf({ host: { cardId: 'attack' } })).toEqual({ cardId: 'attack' });
		expect(await hostOf({ host: { parentUse: true } })).toEqual({ parentUse: true });
		expect(await hostOf()).toEqual({ parentUse: true });
	});
});
