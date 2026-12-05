import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { StepItem } from '#types/useItemStep.d.ts';
import { pickStepItem, useItemStepDependencies } from '../pickStepItem.js';

const FORMS = ['fearsome-beast', 'beast-of-the-pack', 'beast-of-nightmares'];

const refs = FORMS.map((identifier) => ({ identifier, name: identifier, img: null, uuid: null }));

function hero(form: string | null) {
	const items = FORMS.map((identifier) => ({
		id: identifier,
		uuid: `Item.${identifier}`,
		name: identifier,
		type: 'feature',
		system: { identifier },
	}));
	const effects = form
		? [
				{
					id: 'form',
					active: true,
					flags: {},
					system: { form: { creature: { uuid: '', name: form }, identifier: form } },
				},
			]
		: [];
	return { uuid: 'Actor.tessa', name: 'Swiftshift', actor: { items, effects, rules: [] } };
}

function step(notCurrentForm: boolean): Pick<UseItemNode, 'items' | 'notCurrentForm'> {
	return { items: refs, notCurrentForm };
}

const offered = vi.fn(async (_source: unknown, items: StepItem[]) => items[0] ?? null);

afterEach(() => {
	offered.mockClear();
	vi.restoreAllMocks();
});

describe('pickStepItem with Not for the current form', () => {
	it('leaves out the item that gave the current form', async () => {
		vi.spyOn(useItemStepDependencies, 'chooseStepItem').mockImplementation(offered as never);

		await pickStepItem(hero('fearsome-beast') as never, step(true), []);

		const names = offered.mock.calls[0][1].map((item) => item.system?.identifier);
		expect(names).toEqual(['beast-of-the-pack', 'beast-of-nightmares']);
	});

	it('offers every item when it is off, or when the hero is in the normal form', async () => {
		vi.spyOn(useItemStepDependencies, 'chooseStepItem').mockImplementation(offered as never);

		await pickStepItem(hero('fearsome-beast') as never, step(false), []);
		await pickStepItem(hero(null) as never, step(true), []);

		expect(offered.mock.calls.map(([, items]) => items.length)).toEqual([3, 3]);
	});

	it('refuses the use, with nothing to choose, when the current form is the only item', async () => {
		vi.spyOn(useItemStepDependencies, 'chooseStepItem').mockImplementation(offered as never);
		const warn = vi.fn();
		vi.stubGlobal('ui', { notifications: { warn } });
		const only = { items: [refs[0]], notCurrentForm: true };

		expect(await pickStepItem(hero('fearsome-beast') as never, only, [])).toBeNull();
		expect(offered).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledOnce();
		vi.unstubAllGlobals();
	});
});
