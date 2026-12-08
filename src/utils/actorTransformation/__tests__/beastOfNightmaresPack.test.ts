import { beforeEach, describe, expect, it, vi } from 'vitest';
import { standInCreature } from '../../../../tests/fixtures/actorTransformation.js';
import { effectNamed, readItem } from '../../../../tests/fixtures/packContent.js';
import { NimbleChatMessage } from '../../../documents/chatMessage.js';
import type { ItemActorTransformation } from '../../../models/activeEffect/nimbleEffectChoices.js';
import { GrantMovementRule } from '../../../models/rules/grantMovement.js';
import { SpeedBonusRule } from '../../../models/rules/speedBonus.js';
import { UNARMED_STRIKE } from '../../damage/unarmedStrikeId.js';
import { actorTransformWithEffect } from '../actorTransformWithEffect.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { endActorTransformation } from '../endActorTransformation.js';
import { unusableReason } from '../unusableReason.js';

const STORMSHIFTER = 'packs/classFeatures/core/stormshifter';
const NIGHTMARES = `${STORMSHIFTER}/direbeast-form/beast-of-nightmares.json`;
const BEASTSHIFT = `${STORMSHIFTER}/stormshifter-progression/beastshift.json`;
const OLD_SILENT_ID = 'b3LE6GHrQIKJltSQ';

type Json = Record<string, any>;
type Step = Json & { id: string; type: string };

const item = () => readItem(NIGHTMARES);
const effect = () => effectNamed(item(), 'Beast of Nightmares');
const silent = () => effectNamed(item(), 'Silent But Deadly');
const beastshiftEffect = () => effectNamed(readItem(BEASTSHIFT), 'Beastshift');
const transformation = () => effect().system.transformation as Json;
const sting = () =>
	(transformation().moreAbilities as Json[]).find(({ name }) => name === 'Sting') as Json;
const stingSteps = () => sting().system.activation.effects as Step[];
const ruleOf = (rules: Json[], type: string) => rules.find((rule) => rule.type === type);
const withoutId = ({ id: _id, ...rest }: Json) => rest;

type Movement = Record<'walk' | 'climb' | 'swim', number>;
type SpeedRule = { prePrepareData(): void; afterPrepareData(): void };

/** A rule of this class on a hero's boots, as the actor runs it. */
function bootsRule<T>(Rule: new (data: never, options: never) => T, data: Json, actor: object): T {
	const item = { isEmbedded: true, actor, name: 'Boots', uuid: 'Item.boots', getDomain: () => [] };
	const rule = new Rule(
		{ ...data, label: '', disabled: false } as never,
		{
			parent: item,
			strict: false,
		} as never,
	);
	Object.assign(rule as object, data, { disabled: false });
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', { get: () => ({ size: 0 }), configurable: true });
	return rule;
}

/**
 * The Speeds of a hero with Speed 6 in the form, in the actor's prepare order: the form's
 * initial changes, then the rules' numeric bonuses, then the rules' formulas.
 */
function speedsInActorTransform(rules: Json[]): Movement {
	const movement: Movement = { walk: 6, climb: 0, swim: 0 };
	const actor = {
		system: { attributes: { movement } },
		_source: { system: { attributes: { movement: { ...movement } } } },
		getRollData: () => ({ attributes: { movement } }),
	};
	for (const change of effect().system.changes as Json[]) {
		if (change.phase !== 'initial' || change.type !== 'override') continue;
		foundry.utils.setProperty(actor, change.key, Number(change.value));
	}
	const built = rules.map(
		(data) =>
			bootsRule(
				(data.type === 'speedBonus' ? SpeedBonusRule : GrantMovementRule) as never,
				data,
				actor,
			) as SpeedRule,
	);
	for (const rule of built) rule.prePrepareData();
	for (const rule of built) rule.afterPrepareData();
	return movement;
}

/** A Stormshifter with a staff, a spell and a rope, after Beast of Nightmares. */
async function shifted() {
	const tessa = Object.assign(
		standInCreature({
			name: 'Tessa',
			system: { attributes: { hp: { value: 14, max: 20, temp: 0 }, movement: { walk: 6 } } },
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
		{ userUuid: tessa.uuid, identifier: 'beast-of-nightmares' },
	);
	return tessa;
}

/**
 * 1d4 (`die`, and `more` when it explodes) piercing, 3xLVL acid and 1xLVL acid at level 3. The use rolls
 * every step, so the crit acid has a roll on a hit too. With `oneAcidPart`, a crit deals its acid as one
 * 4xLVL part instead, as the book prints it.
 */
function stingCard({
	die,
	more = null,
	oneAcidPart = false,
}: {
	die: number;
	more?: number | null;
	oneAcidPart?: boolean;
}) {
	const crit = more !== null;
	const results = [die, ...(crit ? [more] : [])].map((result) => ({ result, active: true }));
	const withRoll = (step: Step, total: number, terms: object[]): Step => ({
		...step,
		roll: { class: 'DamageRoll', formula: step.formula, total, isCritical: crit, terms },
	});
	const flat = (total: number) => [{ number: total }];
	const [fang, acid] = stingSteps();
	const critAcid = fang.on.criticalHit.find((step: Step) => step.type === 'damage') as Step;
	const fangWithRoll = withRoll(
		fang,
		results.reduce((sum, { result }) => sum + result, 0),
		[{ number: 1, faces: 4, results }],
	);
	fangWithRoll.on = {
		...fang.on,
		criticalHit: oneAcidPart ? [] : [withRoll(critAcid, 3, flat(3))],
	};
	const acidTotal = oneAcidPart ? 12 : 9;
	const card = new NimbleChatMessage({
		type: 'feature',
		system: {
			targets: ['Scene.s.Token.ogre'],
			isCritical: crit,
			isMiss: false,
			activation: { effects: [fangWithRoll, withRoll(acid, acidTotal, flat(acidTotal))] },
		},
	} as unknown as ChatMessage.CreateData);
	return card.cardDamage.breakdown('Scene.s.Token.ogre')?.total;
}

describe('Beast of Nightmares', () => {
	it("costs 1 action and 1 charge from Beastshift's pool, with Use without a charge", () => {
		const { system } = item();

		expect(system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(ruleOf(system.rules, 'chargeConsumer')).toMatchObject({
			poolIdentifier: 'beastshift',
			poolScope: 'item',
			cost: '1',
			allowFree: true,
		});
	});

	it('turns the hero into a Tiny beast with the feature image and a half-space token', async () => {
		const tessa = await shifted();
		const form = (tessa.effects[0] as Json).system.form;

		expect(currentActorTransform(tessa)?.name).toBe('Beast of Nightmares');
		expect(tessa.size()).toBe('tiny');
		expect(tessa.img).toBe(item().img);
		expect(form.tokenSize).toMatchObject({ width: 0.5, height: 0.5 });
	});

	it("keeps, ends and has the Tiny rules as Beastshift's, with a choice of Chimeric Boons", () => {
		const beastshift = beastshiftEffect().system;
		const tiny = (rules: Json[]) =>
			rules.filter(({ type }) => type === 'modifyIncomingAttack').map(withoutId);

		expect(transformation().keep).toEqual(beastshift.transformation.keep);
		expect(transformation().keepAtEnd).toEqual(beastshift.transformation.keepAtEnd);
		expect(effect().system.lastsUntil).toEqual(beastshift.lastsUntil);
		expect(tiny(effect().system.rules)).toEqual(tiny(beastshift.rules));
		expect(transformation()).toMatchObject({
			endable: true,
			features: { from: 'group', group: 'chimeric-boon' },
		});
	});

	describe('Speed 2 as the base Speed', () => {
		const plusTwo = { type: 'speedBonus', value: '2', movementType: null };
		const climbAsSpeed = {
			type: 'grantMovement',
			mode: 'climb',
			speed: '@attributes.movement.walk',
		};

		it('sets the walk to 2 before the rules run', () => {
			expect(effect().system.changes).toEqual([
				expect.objectContaining({
					key: 'system.attributes.movement.walk',
					type: 'override',
					value: '2',
					phase: 'initial',
				}),
			]);
			expect(speedsInActorTransform([]).walk).toBe(2);
		});

		it('adds a +2 bonus on top of the 2', () => {
			expect(speedsInActorTransform([plusTwo]).walk).toBe(4);
		});

		it("makes a climb Speed equal to your Speed match the form's Speed and its bonus", () => {
			expect(speedsInActorTransform([plusTwo, climbAsSpeed])).toMatchObject({ walk: 4, climb: 4 });
		});

		it('keeps a fixed swim Speed as it is', () => {
			const swimSix = { type: 'grantMovement', mode: 'swim', speed: '6' };

			expect(speedsInActorTransform([swimSix])).toMatchObject({ walk: 2, swim: 6 });
		});
	});

	it('stops Defend and Interpose while in the form', () => {
		expect(ruleOf(effect().system.rules, 'cannotUse')).toMatchObject({
			actions: ['defend', 'interpose'],
		});
		expect((item().system.rules as Json[]).map(({ type }) => type)).not.toContain('cannotUse');
	});

	it('puts the form on at the use, and Silent But Deadly only from its button', () => {
		expect(item().system.activation.effects).toEqual([
			expect.objectContaining({ type: 'applyEffect', effectId: effect()._id, recipient: 'self' }),
			expect.objectContaining({
				type: 'applyEffect',
				effectId: OLD_SILENT_ID,
				recipient: 'self',
				waitsForClick: true,
			}),
		]);
	});

	it('ends Silent But Deadly when the hero attacks, not on a spell, and blocks no targeting', () => {
		expect(silent()._id).toBe(OLD_SILENT_ID);
		expect(silent().system.lastsUntil.map(({ event }: Json) => event)).toEqual(['attack']);
		expect(silent().system.rules).toEqual([]);
		expect(silent().system.transformation ?? null).toBeNull();
	});

	it('gives Sting: 1 action, Reach 0, 1d4 piercing and 3xLVL acid, all ignoring armor', () => {
		const [fang, acid] = stingSteps();

		expect(sting().system).toMatchObject({ identifier: 'sting', subtype: 'action' });
		expect(sting().system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(sting().system.activation.targets).toMatchObject({ attackType: 'reach', distance: 0 });
		expect(fang).toMatchObject({
			type: 'damage',
			damageType: 'piercing',
			formula: '1d4',
			canCrit: true,
			canMiss: true,
			ignoreArmor: true,
		});
		expect(acid).toMatchObject({
			type: 'damage',
			damageType: 'acid',
			formula: '3 * @level',
			ignoreArmor: true,
		});
		expect(acid.on.hit).toEqual([expect.objectContaining({ outcome: 'fullDamage' })]);
	});

	it('adds 1xLVL acid on a crit and keeps the 1d4', () => {
		const [fang] = stingSteps();
		const critAcid = (fang.on.criticalHit as Step[]).find(({ type }) => type === 'damage');

		expect(critAcid).toMatchObject({
			damageType: 'acid',
			formula: '@level',
			ignoreArmor: true,
			parentContext: 'criticalHit',
			parentNode: fang.id,
		});
		expect(critAcid?.on.hit).toEqual([expect.objectContaining({ outcome: 'fullDamage' })]);
		expect(fang.on.hit).toEqual([expect.objectContaining({ outcome: 'fullDamage' })]);
	});

	it('spends the 1/round use from a pool on the feature, which the next round or the end of combat fills', () => {
		const pool = ruleOf(item().system.rules, 'chargePool');

		expect(pool).toMatchObject({
			identifier: 'sting',
			scope: 'item',
			max: '1',
			initial: 'max',
			recoveries: [
				expect.objectContaining({ trigger: 'onRoundStart', mode: 'refresh' }),
				expect.objectContaining({ trigger: 'encounterEnd', mode: 'refresh' }),
			],
		});
		expect(pool?.predicate ?? {}).toEqual({});
		expect(ruleOf(sting().system.rules, 'chargeConsumer')).toMatchObject({
			poolIdentifier: 'sting',
			poolScope: 'item',
			cost: '1',
		});
	});

	it('has Sting only in the form, and makes weapons and Unarmed Strike unusable there', async () => {
		const tessa = await shifted();
		const usable = tessa.items.filter((each) => !unusableReason(tessa as never, each as never));

		expect(usable.map(({ name }) => name)).toEqual(['Zap', 'Rope', 'Sting']);
		expect(unusableReason(tessa as never, UNARMED_STRIKE)).toBeTruthy();

		await endActorTransformation(tessa as never);

		expect(tessa.items.map(({ name }) => name)).toEqual(['Staff', 'Zap', 'Rope']);
	});

	describe('on a Heavy armored target that resists acid, at level 3', () => {
		beforeEach(() => {
			(globalThis as unknown as { fromUuidSync: unknown }).fromUuidSync = vi.fn(() => ({
				actor: { system: { attributes: { armor: 'heavy', damageResistances: ['acid'] } } },
			}));
		});

		it('deals the 1d4 and the halved acid in full past the armor on a hit, with no crit acid', () => {
			expect(stingCard({ die: 2 })).toBe(2 + 5);
		});

		it('deals 1 more on a crit than one 4xLVL acid part would, as accepted', () => {
			expect(stingCard({ die: 4, more: 1 })).toBe(5 + 5 + 2);
			expect(stingCard({ die: 4, more: 1, oneAcidPart: true })).toBe(5 + 6);
		});
	});
});
