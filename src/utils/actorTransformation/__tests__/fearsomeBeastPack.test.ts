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

const STORMSHIFTER = 'packs/classFeatures/core/stormshifter';
const FEARSOME = `${STORMSHIFTER}/direbeast-form/fearsome-beast.json`;
const BEASTSHIFT = `${STORMSHIFTER}/stormshifter-progression/beastshift.json`;

type Json = Record<string, any>;
type Step = Json & { id: string; type: string };

const item = () => readItem(FEARSOME);
const effect = () => effectNamed(item(), 'Fearsome Beast');
const beastshiftEffect = () => effectNamed(readItem(BEASTSHIFT), 'Beastshift');
const transformation = () => effect().system.transformation as Json;
const gore = () => (transformation().moreAbilities as Json[]).find(({ name }) => name === 'Gore');
const effectRule = (type: string) =>
	(effect().system.rules as Json[]).find((rule) => rule.type === type);

const sizeTags = (actor: { size(): string }) => new Set([`self:size:${actor.size()}`]);

/** A Stormshifter with a staff, a spell and a rope, after Fearsome Beast. */
async function shifted() {
	const tessa = Object.assign(
		standInCreature({
			name: 'Tessa',
			system: { attributes: { hp: { value: 14, max: 20, temp: 0 } } },
			items: [],
		}),
		{ isOwner: true, pack: null },
	);
	await tessa.createEmbeddedDocuments('Item', [
		{ name: 'Staff', type: 'object', system: { objectType: 'weapon', identifier: 'staff' } },
		{ name: 'Zap', type: 'spell', system: { identifier: 'zap' } },
		{ name: 'Rope', type: 'object', system: { objectType: 'misc', identifier: 'rope' } },
	]);
	const data = effect();
	await actorTransformWithEffect(
		tessa as never,
		data.system.transformation as ItemActorTransformation,
		data,
		{
			userUuid: tessa.uuid,
			identifier: 'fearsome-beast',
		},
	);
	return tessa;
}

describe('Fearsome Beast', () => {
	it("costs 1 action and 1 charge from Beastshift's pool, with Use without a charge", () => {
		const { system } = item();

		expect(system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(system.rules).toEqual([
			expect.objectContaining({
				type: 'chargeConsumer',
				poolIdentifier: 'beastshift',
				poolScope: 'item',
				cost: '1',
				allowFree: true,
			}),
		]);
	});

	it('turns the hero into a Large beast with the feature image and a 2-space token', async () => {
		const tessa = await shifted();
		const form = (tessa.effects[0] as Json).system.form;

		expect(currentActorTransform(tessa)?.name).toBe('Fearsome Beast');
		expect(tessa.size()).toBe('large');
		expect(tessa.img).toBe(item().img);
		expect(form.tokenSize).toMatchObject({ width: 2, height: 2 });
		expect(currentActorTransform(tessa)).toMatchObject({
			numbers: { hp: 'keep', armor: 'keep', saves: 'keep', speeds: 'keep', defenses: 'keep' },
			maxHp: null,
		});
	});

	it('keeps and ends as Beastshift does, with a choice of Chimeric Boons', () => {
		const { lastsUntil } = beastshiftEffect().system;

		expect(transformation().keep).toEqual(beastshiftEffect().system.transformation.keep);
		expect(effect().system.lastsUntil).toEqual(lastsUntil);
		expect(transformation()).toMatchObject({
			endable: true,
			features: { from: 'group', group: 'chimeric-boon' },
		});
	});

	it('has the two Tiny rules, which do nothing while it is Large', async () => {
		const large = sizeTags(await shifted());
		const onDamage = (effect().system.lastsUntil as Json[]).find(
			(moment) => moment.event === 'takeDamage',
		);
		const incoming = effectRule('modifyIncomingAttack');

		expect(incoming).toMatchObject({ modifier: 'disadvantage' });
		for (const predicate of [onDamage?.predicate, incoming?.predicate]) {
			expect(new Predicate(predicate).test(new Set(['self:size:tiny']))).toBe(true);
			expect(new Predicate(predicate).test(large)).toBe(false);
		}
	});

	it('gives DEX+LVL temp HP linked to the form, which stay on a change of form', () => {
		const steps = item().system.activation.effects as Step[];
		const healing = steps.find((step) => step.type === 'healing');
		const apply = steps.find((step) => step.type === 'applyEffect');

		expect(healing).toMatchObject({
			healingType: 'tempHealing',
			formula: '@dexterity + @level',
			recipient: 'self',
		});
		expect(apply).toMatchObject({
			effectId: effect()._id,
			recipient: 'self',
			tempHealingNodeId: healing?.id,
		});
		expect(transformation().keepTempHpOnChange).toBe(true);
	});

	it('gives Gore: 1 action, 1d6+LVL damage with no type, and LVL temp HP on a hit', () => {
		const { system } = gore() ?? {};
		const [damage] = system.activation.effects as Step[];
		const onHit = damage.on.hit as Step[];

		expect(system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(damage).toMatchObject({ type: 'damage', formula: '1d6+@level', damageType: '' });
		expect(damage).toMatchObject({ canCrit: true, canMiss: true });
		expect(onHit).toEqual([
			expect.objectContaining({ type: 'damageOutcome', outcome: 'fullDamage' }),
			expect.objectContaining({
				type: 'healing',
				healingType: 'tempHealing',
				formula: '@level',
				recipient: 'self',
				parentContext: 'hit',
				parentNode: damage.id,
			}),
		]);
	});

	it('has Gore only in the form, and makes weapons and Unarmed Strike unusable there', async () => {
		const tessa = await shifted();
		const usable = tessa.items.filter((each) => !unusableReason(tessa as never, each as never));

		expect(usable.map(({ name }) => name)).toEqual(['Zap', 'Rope', 'Gore']);
		expect(unusableReason(tessa as never, UNARMED_STRIKE)).toBeTruthy();

		await endActorTransformation(tessa as never);

		expect(tessa.items.map(({ name }) => name)).toEqual(['Staff', 'Zap', 'Rope']);
	});

	it('has Fearsome only on the form: a reroll for 1 mana with Defend and Interpose', () => {
		const reroll = effectRule('reroll');
		const defend = effectRule('defendOption');

		expect(reroll).toMatchObject({
			label: 'Fearsome',
			rolls: ['attack'],
			manaCost: 1,
			keep: 'ownerChooses',
			usedBy: 'target',
		});
		expect(defend).toMatchObject({
			label: 'Fearsome',
			way: 'withDefend',
			useReroll: true,
			alsoInterpose: true,
		});
		expect(effect().transfer).toBe(false);
		expect((item().system.rules as Json[]).map(({ type }) => type)).toEqual(['chargeConsumer']);
	});
});
