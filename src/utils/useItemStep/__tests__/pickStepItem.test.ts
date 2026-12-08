import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { StepItem } from '#types/useItemStep.d.ts';
import { actorTransformFromItem } from '../../../../tests/fixtures/actorTransformation.js';
import { pickStepItem, useItemStepDependencies } from '../pickStepItem.js';

const ACTOR_TRANSFORMS = ['fearsome-beast', 'beast-of-the-pack', 'beast-of-nightmares'];

const refs = ACTOR_TRANSFORMS.map((identifier) => ({
	identifier,
	name: identifier,
	img: null,
	uuid: null,
}));

/** The step's item, on a hero who knows the three forms and is in `form`. */
function stepSource(form: string | null) {
	const items = ACTOR_TRANSFORMS.map((identifier) => ({
		id: identifier,
		uuid: `Item.${identifier}`,
		name: identifier,
		type: 'feature',
		system: { identifier },
	}));
	const effects = form ? [actorTransformFromItem(form)] : [];
	return { uuid: 'Actor.tessa', name: 'Swiftshift', actor: { items, effects, rules: [] } };
}

function step(notCurrentForm: boolean): Pick<UseItemNode, 'items' | 'notCurrentForm'> {
	return { items: refs, notCurrentForm };
}

const choose = vi.fn(async (_source: unknown, items: StepItem[]) => items[0] ?? null);

afterEach(() => {
	choose.mockClear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('pickStepItem with Not for the current form', () => {
	it('leaves out the item that gave the current form', async () => {
		vi.spyOn(useItemStepDependencies, 'chooseStepItem').mockImplementation(choose as never);

		await pickStepItem(stepSource('fearsome-beast') as never, step(true), []);

		const names = choose.mock.calls[0][1].map((item) => item.system?.identifier);
		expect(names).toEqual(['beast-of-the-pack', 'beast-of-nightmares']);
	});

	it('offers every item when it is off, or when the hero is in the normal form', async () => {
		vi.spyOn(useItemStepDependencies, 'chooseStepItem').mockImplementation(choose as never);

		await pickStepItem(stepSource('fearsome-beast') as never, step(false), []);
		await pickStepItem(stepSource(null) as never, step(true), []);

		expect(choose.mock.calls.map(([, items]) => items.length)).toEqual([3, 3]);
	});

	it('refuses the use, with nothing to choose, when the current form is the only item', async () => {
		vi.spyOn(useItemStepDependencies, 'chooseStepItem').mockImplementation(choose as never);
		const warn = vi.fn();
		vi.stubGlobal('ui', { notifications: { warn } });
		const only = { items: [refs[0]], notCurrentForm: true };

		expect(await pickStepItem(stepSource('fearsome-beast') as never, only, [])).toBeNull();
		expect(choose).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledOnce();
	});
});
