import { describe, expect, it } from 'vitest';
import {
	NOTHING_KEPT,
	standInCreature,
	standInOwl,
} from '../../../../tests/fixtures/transformation.js';
import { currentForm } from '../currentForm.js';
import { endTransformation } from '../endTransformation.js';
import { formIdOf } from '../formPart.js';
import { startTransformation } from '../startTransformation.js';
import { transformControl } from '../transformControl.js';
import { unusableReason } from '../unusableReason.js';

/** A hero with a spell, an ancestry trait and a rope. Identifiers come from the names, as in Foundry. */
async function hero() {
	const tessa = Object.assign(standInCreature(), { isOwner: true, pack: null });
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Heat Lash', type: 'spell', system: { identifier: 'heat-lash' } },
		{ name: 'Lithe', type: 'feature', system: { featureType: 'ancestry', identifier: 'lithe' } },
		{ name: 'Rope', type: 'object', system: { objectType: 'misc', identifier: 'rope' } },
	]);
	return tessa;
}

type Hero = Awaited<ReturnType<typeof hero>>;

const usable = (actor: Hero) =>
	actor.items.filter((item) => !unusableReason(actor, item)).map(({ name }) => name);

describe('a Form from an item', () => {
	it('keeps an item of Always keep in a group that is not kept, and not one of Never keep', async () => {
		const tessa = await hero();

		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: {
				groups: { ...NOTHING_KEPT, otherItems: true },
				always: ['lithe'],
				never: ['rope'],
			},
		});

		expect(usable(tessa)).toEqual(['Lithe']);
	});

	it('does not keep an item that is in both lists', async () => {
		const tessa = await hero();

		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: { always: ['lithe'], never: ['lithe'] },
		});

		expect(usable(tessa)).toEqual(['Heat Lash', 'Rope']);
	});

	it('keeps an item of Always keep that the actor gains in the Form', async () => {
		const tessa = await hero();
		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: { groups: NOTHING_KEPT, always: ['torch'] },
		});

		await tessa.createEmbeddedDocuments('Item', [
			{ name: 'Torch', type: 'object', system: { objectType: 'misc', identifier: 'torch' } },
		]);

		expect(usable(tessa)).toEqual(['Torch']);
	});

	it('has no End transformation when the author leaves it out', async () => {
		const tessa = await hero();

		await startTransformation(tessa, { creature: standInOwl(), endable: false });

		expect(currentForm(tessa)?.endable).toBe(false);
		expect(transformControl(tessa as never)).toBeNull();
	});

	it('has End transformation by default', async () => {
		const tessa = await hero();

		await startTransformation(tessa, { creature: standInOwl() });

		expect(currentForm(tessa)?.endable).toBe(true);
		expect(transformControl(tessa as never)?.label).toBe('End transformation');
	});

	it('gives More abilities as parts of the Form, and they go at the end', async () => {
		const tessa = await hero();
		const claws = { _id: 'claws', name: 'Sharp Claws', type: 'feature', system: {}, effects: [] };

		await startTransformation(tessa, { creature: standInOwl(), moreAbilities: [claws] });

		const formId = currentForm(tessa)?.effectId;
		const given = tessa.items.find((item) => item.name === 'Sharp Claws');
		expect(given && formIdOf(given as never)).toBe(formId);
		expect(given?.id).not.toBe('claws');

		await endTransformation(tessa);

		expect(tessa.items.map(({ name }) => name)).toEqual(['Heat Lash', 'Lithe', 'Rope']);
	});

	it('gives each More ability its own id, as the Form tab stores them with none', async () => {
		const tessa = await hero();
		const stored = (name: string) => ({ name, type: 'feature', system: {}, effects: [] });

		await startTransformation(tessa, {
			creature: standInOwl(),
			moreAbilities: [stored('Sharp Claws'), stored('Thick Hide')],
		});

		const ids = tessa.items
			.filter((item) => ['Sharp Claws', 'Thick Hide'].includes(item.name))
			.map(({ id }) => id);
		expect(new Set(ids).size).toBe(2);
	});

	it("is the item's effect: its name, image, origin, Lasts Until, rules and changes stay", async () => {
		const tessa = await hero();
		const lastsUntil = [{ kind: 'time', value: 1, units: 'hours' }];
		const rules = [{ id: 'swift', type: 'speedBonus', value: '2' }];
		const change = { key: 'system.attributes.armor.value', mode: 2, value: '1' };

		await startTransformation(tessa, {
			creature: standInOwl(),
			effect: {
				name: 'Beastshift',
				img: 'icons/beastshift.webp',
				origin: 'Actor.Tessa.Item.beastshift',
				system: { lastsUntil, rules, changes: [change] },
			},
		});

		const [effect] = tessa.effects as unknown as {
			name: string;
			img: string;
			origin: string;
			system: { lastsUntil: object[]; rules: object[]; changes: object[]; form: object };
		}[];
		expect(effect).toMatchObject({
			name: 'Beastshift',
			img: 'icons/beastshift.webp',
			origin: 'Actor.Tessa.Item.beastshift',
			system: { lastsUntil, rules },
		});
		expect(effect?.system.changes).toContainEqual(change);
		expect(effect?.system.changes.length).toBeGreaterThan(1);
		expect(effect?.system.form).toBeTruthy();
	});
});
