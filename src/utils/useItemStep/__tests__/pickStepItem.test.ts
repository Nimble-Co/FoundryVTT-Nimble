import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { StepItem } from '#types/useItemStep.d.ts';
import { actorTransformFromItem } from '../../../../tests/fixtures/actorTransformation.js';
import { setUserIsGm, unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.js';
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

describe('pickStepItem with a spell the player chooses', () => {
	const spell = (id: string, tier: number, school: string) => ({
		id,
		uuid: `Item.${id}`,
		name: id,
		type: 'spell',
		system: { identifier: id, tier, school },
	});
	const STORMS = {
		id: 'storms',
		uuid: 'Item.storms',
		name: 'Master of Storms',
		type: 'feature',
		system: {
			identifier: 'master-of-storms',
			rules: [{ type: 'grantSpells', mode: 'auto', schools: ['lightning', 'wind'] }],
		},
	};
	const caster = {
		uuid: 'Actor.tessa',
		name: 'Overcharge',
		actor: {
			items: [
				STORMS,
				spell('zap', 0, 'lightning'),
				spell('gust', 0, 'wind'),
				spell('ember', 0, 'fire'),
				spell('bolt', 2, 'lightning'),
			],
			effects: [],
			rules: [],
			system: { resources: { highestUnlockedSpellTier: 3 } },
		},
	};

	it('lists the known spells in its tiers and schools, not its items', async () => {
		vi.spyOn(useItemStepDependencies, 'chooseStepItem').mockImplementation(choose as never);
		const node = {
			items: [],
			spellTiers: { lowest: 0, highest: 0 },
			spellSchools: { known: true },
		};

		await pickStepItem(caster as never, node, []);

		expect(choose.mock.calls[0][1].map((item) => item.id)).toEqual(['gust', 'zap']);
	});
});

describe('pickStepItem with an unidentified object', () => {
	const ring = () => {
		const { system, ...data } = unidentifiedRing();
		return { ...data, id: 'ring', uuid: 'Item.ring', system: { ...system, identifier: 'ring' } };
	};
	const ringRef = { identifier: 'ring', name: 'Ring of Flight', img: null, uuid: null };
	const step = { items: [ringRef], notCurrentForm: false };

	it.each([
		{ user: 'a player', isGM: false, name: 'Plain Ring' },
		{ user: 'the GM', isGM: true, name: 'Ring of Flight' },
	])('warns $user with the name they see', async ({ isGM, name }) => {
		setUserIsGm(isGM);
		const warn = vi.fn();
		vi.stubGlobal('ui', { notifications: { warn } });
		const own = ring();
		const actor = { items: [own], effects: [], rules: [] };

		await pickStepItem({ ...own, actor } as never, { ...step, items: [] }, []);
		await pickStepItem({ ...own, actor } as never, step, ['Item.ring']);

		expect(warn.mock.calls.map(([text]) => text)).toEqual([
			expect.stringContaining(name),
			expect.stringContaining(name),
		]);
		if (!isGM) expect(warn.mock.calls.flat().join()).not.toContain('Ring of Flight');
	});
});
