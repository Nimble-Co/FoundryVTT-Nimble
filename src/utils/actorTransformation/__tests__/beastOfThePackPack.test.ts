import { describe, expect, it } from 'vitest';
import { standInCreature } from '../../../../tests/fixtures/actorTransformation.js';
import { effectNamed, readItem } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import type { ItemActorTransformation } from '../../../models/activeEffect/nimbleEffectChoices.js';
import { SpeedBonusRule } from '../../../models/rules/speedBonus.js';
import { payloadFromEffect } from '../../actor/applyEffectToActor.js';
import { throwsNoDice, withDiceCountsWorkedOut } from '../../damage/firstDiceOf.js';
import { actorTransformWithEffect } from '../actorTransformWithEffect.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { endActorTransformation } from '../endActorTransformation.js';
import { unusableReason } from '../unusableReason.js';

const DIREBEASTS = 'packs/classFeatures/core/stormshifter/direbeast-form';
const PACK = `${DIREBEASTS}/beast-of-the-pack.json`;
const FEARSOME = `${DIREBEASTS}/fearsome-beast.json`;

type Json = Record<string, any>;
type Step = Json & { id: string; type: string };

const item = () => readItem(PACK);
const effect = () => effectNamed(item(), 'Beast of the Pack');
const fearsomeEffect = () => effectNamed(readItem(FEARSOME), 'Fearsome Beast');
const transformation = () => effect().system.transformation as Json;
const thunderfang = () =>
	(transformation().moreAbilities as Json[]).find(({ name }) => name === 'Thunderfang');
const steps = () => thunderfang()?.system.activation.effects as Step[];
const stepWithType = (damageType: string, formula: RegExp) =>
	steps().find((step) => step.damageType === damageType && formula.test(step.formula));
const pool = () => (item().system.rules as Json[]).find(({ type }) => type === 'chargePool');
const refill = (trigger: string) =>
	(pool()?.recoveries as Json[]).find((recovery) => recovery.trigger === trigger);
/** The identifier the item document gives the feature, as the form tag names it. */
const featureIdentifier = () => item().system.identifier || item().name.slugify({ strict: true });
const withoutId = ({ id: _id, ...rest }: Json) => rest;

/** A Stormshifter with a staff, a spell and a rope, after Beast of the Pack. */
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
		{ userUuid: tessa.uuid, identifier: featureIdentifier() },
	);
	return tessa;
}

/** The form's Speed rule as the hero gets it, from a use with DEX 3. */
function appliedSpeedRule(): Json | undefined {
	const { data } = payloadFromEffect(
		{ toObject: () => structuredClone(effect()) },
		{
			itemUuid: 'Item.pack',
			user: { uuid: 'Actor.tessa', getRollData: () => ({ dexterity: 3 }) } as never,
		},
	);
	return ((data.system as Json).rules as Json[]).find(({ type }) => type === 'speedBonus');
}

/** The walking speed of a hero with this DEX now and Speed 6, after the form's Speed rule. */
function walkWithDex(dexterity: number): number {
	const data = appliedSpeedRule();
	const movement = { walk: 6 };
	const actor = {
		system: { attributes: { movement } },
		getRollData: () => ({ dexterity, attributes: { movement } }),
		getDomain: () => new Set<string>(),
	};
	const parent = { isEmbedded: true, actor, name: 'Beast of the Pack', uuid: 'Effect.pack' };
	const rule = new SpeedBonusRule(data as never, { parent: parent as never, strict: false });
	Object.defineProperty(rule, 'parent', { get: () => parent });
	Object.defineProperty(rule, 'predicate', { get: () => ({ size: 0, test: () => true }) });
	Object.assign(rule, { value: data?.value, movementType: data?.movementType ?? null });
	rule.afterPrepareData();
	return movement.walk;
}

describe('Beast of the Pack', () => {
	it("costs 1 action and 1 charge from Beastshift's pool, with Use without a charge", () => {
		const { system } = item();

		expect(system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(system.rules).toContainEqual(
			expect.objectContaining({
				type: 'chargeConsumer',
				poolIdentifier: 'beastshift',
				poolScope: 'item',
				cost: '1',
				allowFree: true,
			}),
		);
		expect(system.activation.effects).toEqual([
			expect.objectContaining({ type: 'applyEffect', effectId: effect()._id, recipient: 'self' }),
		]);
	});

	it('turns the hero into a Medium beast with the feature image and a 1-space token', async () => {
		const tessa = await shifted();
		const form = (tessa.effects[0] as Json).system.form;

		expect(currentActorTransform(tessa)?.name).toBe('Beast of the Pack');
		expect(tessa.size()).toBe('medium');
		expect(tessa.img).toBe(item().img);
		expect(form.tokenSize).toMatchObject({ width: 1, height: 1 });
	});

	it("keeps, ends and has the Tiny rules as Fearsome Beast's, with a choice of Chimeric Boons", () => {
		const fearsome = fearsomeEffect().system;
		const tiny = (rules: Json[]) =>
			rules.filter(({ type }) => type === 'modifyIncomingAttack').map(withoutId);

		expect(transformation().keep).toEqual(fearsome.transformation.keep);
		expect(transformation().keepAtEnd).toEqual(fearsome.transformation.keepAtEnd);
		expect(effect().system.lastsUntil).toEqual(fearsome.lastsUntil);
		expect(tiny(effect().system.rules)).toEqual(tiny(fearsome.rules));
		expect(transformation()).toMatchObject({
			endable: true,
			features: { from: 'group', group: 'chimeric-boon' },
		});
	});

	it('gives +DEX Speed from the DEX the hero has now: more with a positive DEX, none with 0, less with a negative DEX', () => {
		expect(walkWithDex(3)).toBe(9);
		expect(walkWithDex(0)).toBe(6);
		expect(walkWithDex(-2)).toBe(4);
	});

	it('gives Thunderfang: 1 action, 1d4+LVL piercing that can crit and miss, and its lightning dice on a hit', () => {
		const { system } = thunderfang() ?? {};
		const [fang] = steps();
		const dice = stepWithType('lightning', /@pools\.thunderfang\.current/);

		expect(system).toMatchObject({ identifier: 'thunderfang', subtype: 'action' });
		expect(system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(fang).toMatchObject({
			type: 'damage',
			damageType: 'piercing',
			formula: '1d4+@level',
			canCrit: true,
			canMiss: true,
		});
		expect(fang.on.hit).toEqual([expect.objectContaining({ outcome: 'fullDamage' })]);
		expect(dice?.on.hit).toEqual([expect.objectContaining({ outcome: 'fullDamage' })]);
		expect(dice?.on.miss ?? []).toEqual([]);
	});

	it('rolls 1d4 lightning for each Thunderfang die, and no lightning step with 0 dice', () => {
		const formula = stepWithType('lightning', /@pools/)?.formula ?? '';
		const withDice = (current: number) => ({ pools: { thunderfang: { current } } });

		expect(withDiceCountsWorkedOut(formula, withDice(3))).toBe('3d4');
		expect(throwsNoDice(formula, withDice(0))).toBe(true);
	});

	it('has Thunderfang only in the form, and makes weapons and Unarmed Strike unusable there', async () => {
		const tessa = await shifted();
		const usable = tessa.items.filter((each) => !unusableReason(tessa as never, each as never));

		expect(usable.map(({ name }) => name)).toEqual(['Zap', 'Rope', 'Thunderfang']);

		await endActorTransformation(tessa as never);

		expect(tessa.items.map(({ name }) => name)).toEqual(['Staff', 'Zap', 'Rope']);
	});

	it('keeps the dice in a pool on the feature that starts at 0, shows no maximum and is not on the rail', () => {
		expect(pool()).toMatchObject({
			identifier: 'thunderfang',
			scope: 'item',
			initial: 'zero',
			hideMax: true,
			showAsResource: false,
		});
		expect(pool()?.predicate ?? {}).toEqual({});
		expect(Number(pool()?.max)).toBeGreaterThanOrEqual(99);
	});

	it('adds 1 die for a crit or a kill only in this form, and sets the dice to 0 when combat ends', () => {
		const inActorTransform = (identifier: string) =>
			new Predicate(refill('onCritOrKill')?.predicate).test(new Set([`self:form:${identifier}`]));

		expect(refill('onCritOrKill')).toMatchObject({ mode: 'add', value: '1' });
		expect(featureIdentifier()).toBe('beast-of-the-pack');
		expect(inActorTransform(featureIdentifier())).toBe(true);
		expect(inActorTransform('fearsome-beast')).toBe(false);
		expect(new Predicate(refill('onCritOrKill')?.predicate).test(new Set())).toBe(false);
		expect(refill('encounterEnd')).toMatchObject({ mode: 'set', value: '0' });
		expect(pool()?.recoveries).toHaveLength(2);
	});

	it('has Supercharge on Thunderfang: 0 to WIL mana, which the window always asks for', () => {
		expect(thunderfang()?.system.rules).toEqual([
			expect.objectContaining({
				type: 'resourceCost',
				kind: 'mana',
				spendMode: 'variable',
				min: '0',
				max: '@will',
			}),
		]);
		expect((item().system.rules as Json[]).map(({ type }) => type)).not.toContain('resourceCost');
	});

	it('deals 1d8 lightning for each mana to the targets on a hit, and to the user on a miss', () => {
		const supercharge = stepWithType('lightning', /@cost\.mana/);

		expect(supercharge?.formula).toBe('(@cost.mana)d8');
		expect(supercharge?.on.hit).toEqual([expect.not.objectContaining({ recipient: 'self' })]);
		expect(supercharge?.on.miss).toEqual([
			expect.objectContaining({ type: 'damageOutcome', outcome: 'fullDamage', recipient: 'self' }),
		]);
		expect(throwsNoDice(supercharge?.formula ?? '', { cost: { mana: 0 } })).toBe(true);
	});
});
