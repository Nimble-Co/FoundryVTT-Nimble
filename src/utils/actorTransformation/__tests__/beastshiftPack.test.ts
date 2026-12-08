import { describe, expect, it } from 'vitest';
import { standInCreature } from '../../../../tests/fixtures/actorTransformation.js';
import { effectNamed, readItem } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import type { ItemActorTransformation } from '../../../models/activeEffect/nimbleEffectChoices.js';
import { UNARMED_STRIKE } from '../../damage/unarmedStrikeId.js';
import { actorTransformWithEffect } from '../actorTransformWithEffect.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { endActorTransformation } from '../endActorTransformation.js';
import { unusableReason } from '../unusableReason.js';

const BEASTSHIFT = 'packs/classFeatures/core/stormshifter/stormshifter-progression/beastshift.json';

const item = () => readItem(BEASTSHIFT);
const effect = () => effectNamed(item(), 'Beastshift');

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
const actorTransformOf = (tessa: { effects: unknown[] }) =>
	(tessa.effects[0] as { system: { form: { tokenSize: object; abilities: object } } }).system.form;

/** The size tag that rules and Lasts Until conditions test, as the actor's domain gives it. */
const sizeTags = (tessa: { size(): string }) => new Set([`self:size:${tessa.size()}`]);

/** A Stormshifter with a staff, leather armor, a spell, an ancestry trait and a rope, after Beastshift. */
async function shifted(size?: string) {
	const tessa = stormshifter();
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Staff', type: 'object', system: { objectType: 'weapon', identifier: 'staff' } },
		{ name: 'Leather', type: 'object', system: { objectType: 'armor', identifier: 'leather' } },
		{ name: 'Zap', type: 'spell', system: { identifier: 'zap' } },
		{ name: 'Lithe', type: 'feature', system: { featureType: 'ancestry', identifier: 'lithe' } },
		{ name: 'Rope', type: 'object', system: { objectType: 'misc', identifier: 'rope' } },
	]);
	const data = effect();
	const result = await actorTransformWithEffect(
		tessa as never,
		(size
			? { ...data.system.transformation, none: { ...data.system.transformation.none, size } }
			: data.system.transformation) as ItemActorTransformation,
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
		expect(actorTransformOf(tessa).tokenSize).toMatchObject({ width: 0.5, height: 0.5 });
	});

	it('keeps every number but size, and gives no creature abilities and no features to choose', async () => {
		const { tessa } = await shifted();

		expect(currentActorTransform(tessa)).toMatchObject({
			numbers: { hp: 'keep', armor: 'keep', saves: 'keep', speeds: 'keep', defenses: 'keep' },
			maxHp: null,
		});
		expect(actorTransformOf(tessa).abilities).toMatchObject({
			features: false,
			actions: false,
			bloodied: false,
			lastStand: false,
		});
		expect(tessa.source.system.attributes.hp).toMatchObject({ value: 14, max: 20 });
		expect(effect().system.transformation.features).toMatchObject({ from: 'none' });
	});

	it('stores look-only numbers and no abilities, so a creature that the GM picks gives only look and size', () => {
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

		await endActorTransformation(tessa as never);

		expect(tessa.items.filter((each) => unusableReason(tessa as never, each as never))).toEqual([]);
		expect(unusableReason(tessa as never, UNARMED_STRIKE)).toBeNull();
	});

	it('ends on damage and gives disadvantage while Tiny, and does neither in a Medium form', async () => {
		const [onDamage] = effect().system.lastsUntil.filter(
			({ event }: { event: string }) => event === 'takeDamage',
		);
		const [incoming] = effect().system.rules;
		const tiny = sizeTags((await shifted()).tessa);
		const medium = sizeTags((await shifted('medium')).tessa);

		expect(incoming).toMatchObject({ type: 'modifyIncomingAttack', modifier: 'disadvantage' });
		for (const predicate of [onDamage.predicate, incoming.predicate]) {
			expect(new Predicate(predicate).test(tiny)).toBe(true);
			expect(new Predicate(predicate).test(medium)).toBe(false);
		}
		expect(effect().system.transformation.endable).toBe(true);
	});

	it('still says that the hero can speak with animals', () => {
		expect(item().system.description).toContain('you can speak with animals');
	});
});
