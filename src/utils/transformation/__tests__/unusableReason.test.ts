import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	NOTHING_KEPT,
	standInCreature,
	standInOwl,
} from '../../../../tests/fixtures/transformation.js';
import { UNARMED_STRIKE } from '../../damage/unarmedStrikeId.js';
import { currentForm } from '../currentForm.js';
import { endTransformation } from '../endTransformation.js';
import { FORM_PART_FLAG } from '../formPart.js';
import { startTransformation } from '../startTransformation.js';
import { FORM_ENDED_REASON, UNUSABLE_REASON, unusableReason } from '../unusableReason.js';

/** A hero with one item of each kind. */
async function hero() {
	const tessa = standInCreature();
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Mage', type: 'class', system: {} },
		{ name: 'Elementalist', type: 'subclass', system: {} },
		{ name: 'Fire Blast', type: 'feature', system: { featureType: 'class' } },
		{ name: 'Heat Lash', type: 'spell', system: {} },
		{ name: 'Elf', type: 'ancestry', system: {} },
		{ name: 'Lithe', type: 'feature', system: { featureType: 'ancestry' } },
		{ name: 'Sage', type: 'background', system: {} },
		{ name: 'Tough', type: 'boon', system: {} },
		{ name: 'Dagger', type: 'object', system: { objectType: 'weapon' } },
		{ name: 'Leather', type: 'object', system: { objectType: 'armor' } },
		{ name: 'Buckler', type: 'object', system: { objectType: 'shield' } },
		{ name: 'Rope', type: 'object', system: { objectType: 'misc' } },
		{ name: 'Potion', type: 'object', system: { objectType: 'consumable' } },
	]);
	return tessa;
}

type Hero = Awaited<ReturnType<typeof hero>>;

const item = (actor: Hero, name: string) => actor.items.find((each) => each.name === name)!;

/** The names of the items that are Unusable now. */
const unusable = (actor: Hero) =>
	actor.items.filter((each) => unusableReason(actor, each)).map((each) => each.name);

describe('Unusable', () => {
	it('is nothing with no Form, and nothing with Look only', async () => {
		const tessa = await hero();
		expect(unusable(tessa)).toEqual([]);

		await startTransformation(tessa, { creature: standInOwl() });

		expect(unusable(tessa)).toEqual([]);
		expect(unusableReason(tessa, UNARMED_STRIKE)).toBeNull();
	});

	it('is each item of a group that is not kept, with the reason', async () => {
		const tessa = await hero();

		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: { groups: { spells: false, weapons: false } },
		});

		expect(unusable(tessa)).toEqual(['Heat Lash', 'Dagger']);
		expect(unusableReason(tessa, item(tessa, 'Heat Lash'))).toBe(UNUSABLE_REASON);
	});

	it('is never a class or a subclass', async () => {
		const tessa = await hero();

		await startTransformation(tessa, { creature: standInOwl(), keep: { groups: NOTHING_KEPT } });

		expect(
			tessa.items.filter((each) => !unusableReason(tessa, each)).map((each) => each.name),
		).toEqual(['Mage', 'Elementalist']);
	});

	it.each([
		['classFeatures', ['Fire Blast']],
		['spells', ['Heat Lash']],
		['ancestry', ['Elf', 'Lithe', 'Sage']],
		['boons', ['Tough']],
		['weapons', ['Dagger']],
		['armor', ['Leather', 'Buckler']],
		['otherItems', ['Rope', 'Potion']],
	] as const)('keeps the %s group: %j', async (group, kept) => {
		const tessa = await hero();

		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: { groups: { ...NOTHING_KEPT, [group]: true } },
		});

		const usable = tessa.items
			.filter((each) => !unusableReason(tessa, each))
			.map((each) => each.name);
		expect(usable).toEqual(['Mage', 'Elementalist', ...kept]);
	});

	it('puts a monster feature in the monster abilities group', async () => {
		const tessa = await hero();
		await tessa.createEmbeddedDocuments('Item', [
			{ name: 'Claws', type: 'monsterFeature', system: {} },
		]);

		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: { groups: { monsterAbilities: false } },
		});

		expect(unusable(tessa)).toEqual(['Claws']);
	});

	it('lets a single tick win over its group', async () => {
		const tessa = await hero();

		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: {
				groups: { spells: false },
				items: { [item(tessa, 'Heat Lash').id]: true, [item(tessa, 'Dagger').id]: false },
			},
		});

		expect(unusable(tessa)).toEqual(['Dagger']);
	});

	it("is never one of the Form's own items, and follows the group for an item gained in the Form", async () => {
		const tessa = await hero();
		await startTransformation(tessa, { creature: standInOwl(), keep: { groups: NOTHING_KEPT } });
		const formId = currentForm(tessa)!.effectId;

		await tessa.createEmbeddedDocuments('Item', [
			{
				name: 'Bite',
				type: 'monsterFeature',
				flags: { [SYSTEM_ID]: { [FORM_PART_FLAG]: formId } },
			},
			{ name: 'Scroll of Frost', type: 'spell', system: {} },
		]);

		expect(unusableReason(tessa, item(tessa, 'Bite'))).toBeNull();
		expect(unusableReason(tessa, item(tessa, 'Scroll of Frost'))).toBe(UNUSABLE_REASON);
	});

	it('is a part of a Form that is not on, with its own reason', async () => {
		const tessa = await hero();
		await tessa.createEmbeddedDocuments('Item', [
			{
				name: 'Bite',
				type: 'monsterFeature',
				flags: { [SYSTEM_ID]: { [FORM_PART_FLAG]: 'gone' } },
			},
		]);

		expect(unusableReason(tessa, item(tessa, 'Bite'))).toBe(FORM_ENDED_REASON);
	});

	it('is Unarmed Strike when its group is not kept', async () => {
		const tessa = await hero();

		await startTransformation(tessa, {
			creature: standInOwl(),
			keep: { groups: { unarmedStrike: false } },
		});

		expect(unusableReason(tessa, UNARMED_STRIKE)).toBe(UNUSABLE_REASON);
		expect(unusable(tessa)).toEqual([]);
	});

	it('is nothing again when the Form ends', async () => {
		const tessa = await hero();
		await startTransformation(tessa, { creature: standInOwl(), keep: { groups: NOTHING_KEPT } });

		await endTransformation(tessa);

		expect(unusable(tessa)).toEqual([]);
		expect(unusableReason(tessa, UNARMED_STRIKE)).toBeNull();
	});
});
