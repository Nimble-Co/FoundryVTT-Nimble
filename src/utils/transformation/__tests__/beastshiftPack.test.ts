import { describe, expect, it } from 'vitest';
import { readItem } from '../../../../tests/fixtures/packContent.js';
import { standInCreature } from '../../../../tests/fixtures/transformation.js';
import { Predicate } from '../../../etc/Predicate.js';
import type { ItemTransformation } from '../../../models/activeEffect/nimbleEffectChoices.js';
import { UNARMED_STRIKE } from '../../damage/unarmedStrikeId.js';
import { currentForm } from '../currentForm.js';
import { transformWithEffect } from '../transformWithEffect.js';
import { unusableReason } from '../unusableReason.js';

/** Beastshift as the pack ships it. */

const BEASTSHIFT = 'packs/classFeatures/core/stormshifter/stormshifter-progression/beastshift.json';

const item = () => readItem(BEASTSHIFT);
const effect = () => item().effects[0];

/** A Stormshifter with a staff, leather armor, a spell, an ancestry trait and a rope. */
function stormshifter() {
	return Object.assign(
		standInCreature({
			name: 'Tessa',
			system: { attributes: { hp: { value: 14, max: 20, temp: 0 }, armor: { value: 3 } } },
			items: [],
		}),
		{ isOwner: true, pack: null },
	);
}

/** The Form data on the effect that Beastshift put on the hero. */
const formOf = (tessa: { effects: unknown[] }) =>
	(tessa.effects[0] as { system: { form: { tokenSize: object; abilities: object } } }).system.form;

async function shifted() {
	const tessa = stormshifter();
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Staff', type: 'object', system: { objectType: 'weapon', identifier: 'staff' } },
		{ name: 'Leather', type: 'object', system: { objectType: 'armor', identifier: 'leather' } },
		{ name: 'Zap', type: 'spell', system: { identifier: 'zap' } },
		{ name: 'Lithe', type: 'feature', system: { featureType: 'ancestry', identifier: 'lithe' } },
		{ name: 'Rope', type: 'object', system: { objectType: 'misc', identifier: 'rope' } },
	]);
	const data = effect();
	const result = await transformWithEffect(
		tessa as never,
		data.system.transformation as ItemTransformation,
		data,
		{ userUuid: tessa.uuid, identifier: 'beastshift' },
	);
	return { tessa, result };
}

describe('Beastshift', () => {
	it('costs 1 action and 1 Beastshift charge, with Use without a charge, from DEX charges that return on a Safe Rest', () => {
		const { system } = item();
		const [pool, consumer] = system.rules;

		expect(system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(pool).toMatchObject({
			type: 'chargePool',
			identifier: 'beastshift',
			max: 'max(@dexterity, 0)',
			recoveries: [{ trigger: 'safeRest', mode: 'refresh' }],
		});
		expect(consumer).toMatchObject({
			type: 'chargeConsumer',
			poolIdentifier: 'beastshift',
			cost: '1',
			allowFree: true,
		});
	});

	it('turns the hero into a Tiny beast with the feature image and a half-space token', async () => {
		const { tessa, result } = await shifted();

		expect(result).toMatchObject({ form: 'Beastshift' });
		expect(tessa.size()).toBe('tiny');
		expect(tessa.img).toBe(item().img);
		expect(tessa.tokenLook()).toMatchObject({ texture: { src: item().img } });
		expect(formOf(tessa).tokenSize).toMatchObject({ width: 0.5, height: 0.5 });
	});

	it('keeps every number but size, and gives no creature abilities and no features to choose', async () => {
		const { tessa } = await shifted();

		expect(currentForm(tessa)).toMatchObject({
			numbers: { hp: 'keep', armor: 'keep', saves: 'keep', speeds: 'keep', defenses: 'keep' },
			maxHp: null,
		});
		expect(formOf(tessa).abilities).toMatchObject({
			features: false,
			actions: false,
			bloodied: false,
			lastStand: false,
		});
		expect(tessa.source.system.attributes.hp).toMatchObject({ value: 14, max: 20 });
		expect(effect().system.transformation.features).toMatchObject({ from: 'none' });
	});

	it('keeps the look-only numbers and gives no abilities also when the GM picks a creature', () => {
		expect(effect().system.transformation).toMatchObject({
			numbers: {
				hp: 'keep',
				armor: 'keep',
				saves: 'keep',
				speeds: 'keep',
				size: 'form',
				defenses: 'keep',
			},
			abilities: { features: false, actions: false, bloodied: false, lastStand: false },
		});
	});

	it('makes weapons and Unarmed Strike unusable, and keeps armor, spells, ancestry and other items', async () => {
		const { tessa } = await shifted();
		const usable = tessa.items.filter((each) => !unusableReason(tessa as never, each as never));

		expect(usable.map(({ name }) => name)).toEqual(['Leather', 'Zap', 'Lithe', 'Rope']);
		expect(unusableReason(tessa as never, UNARMED_STRIKE)).toBeTruthy();
	});

	it('ends at 0 HP, on a spell, and on damage only while Tiny', () => {
		const lines = effect().system.lastsUntil.map(
			({ event, predicate }: { event: string; predicate?: object }) => ({
				event,
				predicate: predicate ?? {},
			}),
		);

		expect(lines).toEqual([
			{ event: 'zeroHp', predicate: {} },
			{ event: 'castSpell', predicate: {} },
			{ event: 'takeDamage', predicate: { 'self:size': 'tiny' } },
		]);
		expect(effect().system.transformation.endable).toBe(true);
	});

	it('gives disadvantage on attacks against the hero only while Tiny', () => {
		const [data] = effect().system.rules;
		const whileTiny = new Predicate(data.predicate);

		expect(data).toMatchObject({ type: 'modifyIncomingAttack', modifier: 'disadvantage' });
		expect(whileTiny.test(new Set(['self:size:tiny']))).toBe(true);
		expect(whileTiny.test(new Set(['self:size:medium']))).toBe(false);
	});

	it('still says that the hero can speak with animals', () => {
		expect(item().system.description).toContain('you can speak with animals');
	});
});
