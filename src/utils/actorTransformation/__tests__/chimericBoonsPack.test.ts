import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { standInCreature } from '../../../../tests/fixtures/actorTransformation.js';
import { effectNamed, type Json, readItem } from '../../../../tests/fixtures/packContent.js';
import { RULE_CLASSES } from '../../../config/ruleClasses.js';
import { Predicate } from '../../../etc/Predicate.js';
import type { ItemActorTransformation } from '../../../models/activeEffect/nimbleEffectChoices.js';
import { getSituationalRollModeOptions } from '../../../view/dialogs/CheckRollDialog.utils.js';
import { conditionsMadeDormant } from '../../actor/dormantConditions.js';
import { deliveryOfAttack } from '../../damage/attackDelivery.js';
import { ESCAPE_ROLL_TAG } from '../../rolls/rollTags.js';
import { actorTransformFeatureQuestion } from '../actorTransformFeatureQuestion.js';
import { actorTransformWithEffect } from '../actorTransformWithEffect.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { endActorTransformation } from '../endActorTransformation.js';

const STORMSHIFTER = 'packs/classFeatures/core/stormshifter';
const BOONS = `${STORMSHIFTER}/chimeric-boon`;
const FANG = `${STORMSHIFTER}/stormshifter-subclasses/circle-of-fang-and-claw`;
const ACTOR_TRANSFORMS = {
	'Fearsome Beast': `${STORMSHIFTER}/direbeast-form/fearsome-beast.json`,
	'Beast of the Pack': `${STORMSHIFTER}/direbeast-form/beast-of-the-pack.json`,
	'Beast of Nightmares': `${STORMSHIFTER}/direbeast-form/beast-of-nightmares.json`,
} as const;
type ActorTransformName = keyof typeof ACTOR_TRANSFORMS;
const BEASTSHIFT = `${STORMSHIFTER}/stormshifter-progression/beastshift.json`;
const BOON_FILES = {
	'Beast of the Sea': `${BOONS}/beast-of-the-sea.json`,
	Climber: `${BOONS}/climber.json`,
	'Fleet Footed': `${BOONS}/fleet-footed.json`,
	Earthwalker: `${BOONS}/earthwalker.json`,
	'Keen Senses': `${BOONS}/keen-senses.json`,
	'Leader of the Pack': `${BOONS}/leader-of-the-pack.json`,
	Phasebeast: `${BOONS}/phasebeast.json`,
	'Prehensile Tail': `${BOONS}/prehensile-tail.json`,
	Winged: `${BOONS}/winged.json`,
} as const;
type BoonName = keyof typeof BOON_FILES;
const BOON_NAMES = Object.keys(BOON_FILES) as BoonName[];

const boon = (name: BoonName) => readItem(BOON_FILES[name]);
const actorTransformEffect = (name: ActorTransformName) =>
	effectNamed(readItem(ACTOR_TRANSFORMS[name]), name);
const boonEffect = (name: BoonName) => {
	const effects = boon(name).effects as Json[];
	expect(effects).toHaveLength(1);
	return effects[0] as Json;
};
const masterOfForms = (file: string) =>
	(readItem(`${FANG}/${file}`).system.rules as Json[]).filter(
		({ type }) => type === 'moreFeaturesToChoose',
	);

/** A creature for the rules: the effects' rules of these boons, on the creature as Foundry has them. */
function creatureWith(
	sources: { effect: Json; name: string }[],
	{ walk = 6, dexterity = 0, type = 'character', size = 'medium' } = {},
) {
	const movement = { walk, climb: 0, swim: 0, burrow: 0, fly: 0 };
	const actor = Object.create(Actor.prototype) as Json;
	Object.assign(actor, {
		type,
		uuid: 'Actor.tessa',
		name: 'Tessa',
		system: { attributes: { movement, sizeCategory: size, armor: { components: [] as Json[] } } },
		_source: { system: { attributes: { movement: { ...movement } } } },
		getRollData: () => ({ dexterity, level: 6, attributes: { movement } }),
		getDomain: () => new Set<string>(),
	});
	actor.rules = sources.flatMap(({ effect, name }) => {
		const parent = {
			documentName: 'ActiveEffect',
			target: actor,
			parent: actor,
			name,
			uuid: `Actor.tessa.ActiveEffect.${effect._id ?? name}`,
			system: effect.system,
		};
		return ((effect.system.rules ?? []) as Json[]).map((source) => {
			const Rule = RULE_CLASSES[source.type as keyof typeof RULE_CLASSES] as unknown as new (
				data: never,
				options: never,
			) => Json;
			const rule = new Rule(source as never, { strict: false } as never);
			Object.defineProperty(rule, 'parent', { value: parent, configurable: true });
			Object.assign(rule, source, {
				disabled: false,
				predicate: new Predicate((source.predicate ?? {}) as never),
			});
			return rule;
		});
	});
	actor.rules.sort((a: Json, b: Json) => a.priority - b.priority);
	return actor;
}

const withBoons = (names: BoonName[], form?: ActorTransformName) => [
	...(form ? [{ effect: actorTransformEffect(form), name: form }] : []),
	...names.map((name) => ({ effect: boonEffect(name), name })),
];

/** The Speeds in the actor's prepare order: the initial changes, the numeric rules, then the formulas. */
function speeds(
	names: BoonName[],
	form?: ActorTransformName,
	options: { dexterity?: number } = {},
) {
	const actor = creatureWith(withBoons(names, form), options);
	for (const change of form ? (actorTransformEffect(form).system.changes as Json[]) : []) {
		if (change.phase === 'initial' && change.type === 'override') {
			foundry.utils.setProperty(actor, change.key, Number(change.value));
		}
	}
	for (const rule of actor.rules) rule.prePrepareData?.();
	for (const rule of actor.rules) rule.afterPrepareData?.();
	return actor.system.attributes.movement as Json;
}

const ticks = (names: BoonName[], context: Parameters<typeof getSituationalRollModeOptions>[1]) =>
	getSituationalRollModeOptions(creatureWith(withBoons(names)) as never, context).map(
		({ label }) => label,
	);

const HOMEBREW = {
	_id: 'homebrewBoon0001',
	name: 'Proof Thick Hide',
	type: 'feature',
	system: { group: 'chimeric-boon', description: '', rules: [] },
	effects: [],
};

/** A Stormshifter who knows these boons, and a homebrew boon of the same group. */
async function knowing(known: BoonName[], { homebrew = false } = {}) {
	const tessa = Object.assign(
		standInCreature({
			name: 'Tessa',
			system: { attributes: { hp: { value: 20, max: 20, temp: 0 }, movement: { walk: 6 } } },
			items: [],
		}),
		{ isOwner: true, pack: null },
	);
	const sources = [...known.map(boon), ...(homebrew ? [HOMEBREW] : [])];
	const made = await tessa.createEmbeddedDocuments('Item', sources);
	made.forEach((item: Json, index: number) => {
		const source = sources[index] as Json;
		Object.assign(item, {
			uuid: `Actor.Tessa.Item.${item.id}`,
			toObject: () => structuredClone(source),
		});
	});
	return tessa;
}

const uuidOf = (tessa: Json, name: string) =>
	(tessa.items as Json[]).find((item) => item.name === name)?.uuid as string;

/** A Direbeast form started with these chosen boons. */
async function shifted(form: ActorTransformName, known: BoonName[], chosen: BoonName[]) {
	const tessa = await knowing(known);
	const data = structuredClone(actorTransformEffect(form));
	data.system.transformation.features.chosen = chosen.map((name) => uuidOf(tessa, name));
	await actorTransformWithEffect(
		tessa as never,
		data.system.transformation as ItemActorTransformation,
		data,
		{
			userUuid: tessa.uuid,
			identifier: form.slugify({ strict: true }),
		},
	);
	return tessa;
}

/** The shared stand-in Roll, with the Math functions that Foundry's Roll knows by name, such as floor(). */
function rollWithMath() {
	const StandIn = (globalThis as unknown as { Roll: new (...args: unknown[]) => Json }).Roll;
	return class RollWithMath extends StandIn {
		evaluateSync(options?: object) {
			this._formula = String(this._formula).replace(
				/\b(floor|ceil|round|abs|min|max)\(/g,
				'Math.$1(',
			);
			return super.evaluateSync(options);
		}
	};
}

describe('Chimeric Boons', () => {
	beforeAll(() => {
		vi.stubGlobal('Roll', rollWithMath());
	});

	afterAll(() => {
		vi.unstubAllGlobals();
	});

	describe('the choice', () => {
		it.each(Object.keys(ACTOR_TRANSFORMS) as ActorTransformName[])(
			'%s lets the player choose 1 boon',
			(form) => {
				expect(actorTransformEffect(form).system.transformation.features).toMatchObject({
					from: 'group',
					group: 'chimeric-boon',
					count: 1,
				});
			},
		);

		it('Beastshift has no boon choice', () => {
			expect(
				effectNamed(readItem(BEASTSHIFT), 'Beastshift').system.transformation.features,
			).toMatchObject({ from: 'none' });
		});

		it('Master of Forms and Master of Forms (2) each add 1 to the forms with the boon group', () => {
			for (const file of ['master-of-forms.json', 'master-of-forms-2.json']) {
				expect(masterOfForms(file)).toEqual([
					expect.objectContaining({ featureGroup: 'chimeric-boon', forms: [], amount: '1' }),
				]);
			}
		});

		it.each([
			[6, [], 1],
			[11, ['master-of-forms.json'], 2],
			[15, ['master-of-forms.json', 'master-of-forms-2.json'], 3],
		])(
			'lets a hero of level %i choose 1, 2 or 3 of the known boons, a homebrew boon too',
			async (_level, files, max) => {
				const tessa = await knowing(['Climber', 'Keen Senses'], { homebrew: true });
				const Rule = RULE_CLASSES.moreFeaturesToChoose;
				const owner = {
					isEmbedded: true,
					actor: tessa,
					name: 'Master of Forms',
					getDomain: () => new Set(),
				};
				(tessa as Json).rules = files.flatMap((file) =>
					masterOfForms(file).map((source) => {
						const rule = new Rule(source as never, { strict: false } as never) as unknown as Json;
						Object.defineProperty(rule, 'parent', { value: owner, configurable: true });
						Object.assign(rule, source, { disabled: false, predicate: new Predicate({} as never) });
						return rule;
					}),
				);

				const question = await actorTransformFeatureQuestion(
					tessa as never,
					actorTransformEffect('Fearsome Beast').system.transformation.features,
					{ onUser: true, identifier: 'fearsome-beast' },
				);

				expect(question?.max).toBe(max);
				expect(question?.options.map(({ name }) => name)).toEqual([
					'Climber',
					'Keen Senses',
					'Proof Thick Hide',
				]);
			},
		);
	});

	describe('the boon items', () => {
		it.each(BOON_NAMES)(
			'%s gives nothing while it is only known: its parts are on an effect that is not always on',
			(name) => {
				const item = boon(name);

				expect(item.system.rules).toEqual([]);
				expect(boonEffect(name)).toMatchObject({ name, transfer: false, disabled: false });
				expect(boonEffect(name).system.rules.length).toBeGreaterThan(0);
			},
		);

		it('keeps the printed text of each boon', () => {
			expect(boon('Beast of the Sea').system.description).toBe(
				'<p>Can move, breathe, and fight underwater without penalty.</p>',
			);
			expect(boon('Earthwalker').system.description).toContain('(leaving a tunnel behind)');
		});
	});

	describe('in a Form', () => {
		it('puts the effects of the chosen boons on the hero as parts of the Form, and ends them with it', async () => {
			const tessa = await shifted(
				'Fearsome Beast',
				['Climber', 'Fleet Footed', 'Keen Senses'],
				['Fleet Footed', 'Keen Senses'],
			);
			const formId = currentActorTransform(tessa)?.effectId;
			const parts = (tessa.effects as Json[]).filter(
				(effect) => effect.flags?.nimble?.form === formId,
			);

			expect(parts.map(({ name }) => name)).toEqual(['Fleet Footed', 'Keen Senses']);

			await endActorTransformation(tessa as never);

			expect(tessa.effects).toEqual([]);
		});
	});

	describe('Speeds, after the bonuses', () => {
		it('gives a swim Speed and a climb Speed equal to your Speed', () => {
			expect(speeds(['Beast of the Sea'])).toMatchObject({ walk: 6, swim: 6 });
			expect(speeds(['Climber'])).toMatchObject({ walk: 6, climb: 6 });
		});

		it('gives Earthwalker a burrow Speed of half your Speed, rounded down', () => {
			expect(speeds(['Earthwalker'])).toMatchObject({ walk: 6, burrow: 3 });
			expect(speeds(['Earthwalker', 'Fleet Footed'])).toMatchObject({ walk: 8, burrow: 4 });
		});

		it.each([
			['Beast of the Sea', 'swim'],
			['Climber', 'climb'],
		] as const)('adds Fleet Footed first: %s has a %s Speed of 8', (name, mode) => {
			expect(speeds(['Fleet Footed', name])).toMatchObject({ walk: 8, [mode]: 8 });
			expect(speeds([name, 'Fleet Footed'])).toMatchObject({ walk: 8, [mode]: 8 });
		});

		it('reads Beast of Nightmares: Speed 2, 4 with Fleet Footed, and burrow at half of that', () => {
			expect(speeds(['Climber'], 'Beast of Nightmares')).toMatchObject({ walk: 2, climb: 2 });
			expect(
				speeds(['Fleet Footed', 'Beast of the Sea', 'Earthwalker'], 'Beast of Nightmares'),
			).toMatchObject({
				walk: 4,
				swim: 4,
				burrow: 2,
			});
			expect(speeds(['Earthwalker'], 'Beast of Nightmares').burrow).toBe(1);
		});

		it('gives Winged a fly Speed equal to your Speed, after Fleet Footed, and 2 in Beast of Nightmares', () => {
			expect(speeds(['Winged'])).toMatchObject({ walk: 6, fly: 6 });
			expect(speeds(['Winged', 'Fleet Footed'])).toMatchObject({ walk: 8, fly: 8 });
			expect(speeds(['Winged'], 'Beast of Nightmares')).toMatchObject({ walk: 2, fly: 2 });
		});

		it("reads Beast of the Pack's +DEX before the boon Speeds", () => {
			expect(
				speeds(['Fleet Footed', 'Climber'], 'Beast of the Pack', { dexterity: 3 }),
			).toMatchObject({
				walk: 11,
				climb: 11,
			});
		});
	});

	describe('the other parts, from an effect', () => {
		it('gives Earthwalker +2 armor', () => {
			const actor = creatureWith(withBoons(['Earthwalker']));
			for (const rule of actor.rules) rule.afterPrepareData?.();

			expect(actor.system.attributes.armor.components).toEqual([
				expect.objectContaining({ mode: 'add', value: 2 }),
			]);
		});

		it('gives advantage on Stealth (Fleet Footed) and Perception (Keen Senses)', () => {
			const steps = (name: BoonName, skill: string) =>
				creatureWith(withBoons([name]))
					.rules.filter(({ type }: Json) => type === 'skillRollMode')
					.map((rule: Json) => rule.stepFor(skill));

			expect(steps('Fleet Footed', 'stealth')).toEqual([1]);
			expect(steps('Keen Senses', 'perception')).toEqual([1]);
		});

		it('offers a tick against Grappled on STR and DEX saves, and once on Escape (Fleet Footed)', () => {
			const grappled = ['Against Grappled'];
			expect(ticks(['Fleet Footed'], { type: 'savingThrow', saveKey: 'strength' })).toEqual(
				grappled,
			);
			expect(ticks(['Fleet Footed'], { type: 'savingThrow', saveKey: 'dexterity' })).toEqual(
				grappled,
			);
			expect(ticks(['Fleet Footed'], { type: 'savingThrow', saveKey: 'will' })).toEqual([]);
			expect(
				ticks(['Fleet Footed'], {
					type: 'savingThrow',
					saveKey: 'strength',
					rollTags: [ESCAPE_ROLL_TAG],
				}),
			).toEqual(grappled);
		});

		it('offers a tick against Prone on STR, DEX and WIL saves (Earthwalker)', () => {
			for (const saveKey of ['strength', 'dexterity', 'will']) {
				expect(ticks(['Earthwalker'], { type: 'savingThrow', saveKey })).toEqual(['Against Prone']);
			}
			expect(ticks(['Earthwalker'], { type: 'savingThrow', saveKey: 'intelligence' })).toEqual([]);
		});

		it('offers an Assess tick, but not a second advantage on a Perception Assess (Keen Senses)', () => {
			const assess = (skillKey: string) =>
				ticks(['Keen Senses'], { type: 'skillCheck', skillKey, rollTags: ['roll:assess'] });

			expect(assess('insight')).toEqual(['Keen Senses on Assess']);
			expect(assess('perception')).toEqual([]);
		});

		it('lets Blinded work again when the Form ends (Keen Senses)', async () => {
			const tessa = await shifted('Fearsome Beast', ['Keen Senses'], ['Keen Senses']);
			const dormant = () => [
				...conditionsMadeDormant(
					creatureWith((tessa.effects as Json[]).map((effect) => ({ effect, name: effect.name })))
						.rules,
				),
			];

			expect(dormant()).toEqual(['blinded']);

			await endActorTransformation(tessa as never);

			expect(dormant()).toEqual([]);
		});

		it('makes Blinded do nothing, also when the hero already has it (Keen Senses)', () => {
			const actor = creatureWith(withBoons(['Keen Senses']));

			expect([...conditionsMadeDormant(actor.rules)]).toEqual(['blinded']);
			expect([...conditionsMadeDormant(creatureWith(withBoons(['Climber'])).rules)]).toEqual([]);
		});

		describe('Prehensile Tail', () => {
			const hit = { isCritical: false, isMiss: false, isAttack: true };
			const crit = { isCritical: true, isMiss: false, isAttack: true };
			const actorTransformAttack = (form: ActorTransformName) =>
				actorTransformEffect(form).system.transformation.moreAbilities[0] as Json;
			/** The steps that Prehensile Tail puts on the card of an attack. */
			const tailSteps = (
				context: { isCritical: boolean; isMiss: boolean; isAttack: boolean },
				delivery: string | null,
				size = 'medium',
			) =>
				creatureWith(withBoons(['Prehensile Tail']), { size }).rules.flatMap((rule: Json) =>
					rule.getActivationCardNodes({ ...context, delivery }),
				);

			it.each([
				['Fearsome Beast', 'Gore'],
				['Beast of the Pack', 'Thunderfang'],
				['Beast of Nightmares', 'Sting'],
			] as const)('makes a hit or a crit with %s (%s) Grapple the target', (form, name) => {
				const attack = actorTransformAttack(form);
				const delivery = deliveryOfAttack(attack.system.activation, { type: 'character' }, attack);

				expect(attack.name).toBe(name);
				for (const context of [hit, crit]) {
					expect(tailSteps(context, delivery)).toEqual([
						expect.objectContaining({ type: 'applyEffect', condition: 'grappled' }),
					]);
				}
			});

			it('works for a spell with Reach, and not for a ranged attack or a miss', () => {
				const spell = (attackType: string) =>
					deliveryOfAttack({ targets: { attackType } }, { type: 'character' }, { type: 'spell' });

				expect(tailSteps(hit, spell('reach'))).toHaveLength(1);
				expect(tailSteps(hit, spell('range'))).toEqual([]);
				expect(tailSteps({ ...hit, isMiss: true }, spell('reach'))).toEqual([]);
			});

			it("gives the step only to targets of the hero's current size or smaller", () => {
				expect(tailSteps(hit, 'melee')).toEqual([
					expect.objectContaining({ largestTargetSize: 'medium' }),
				]);
				expect(tailSteps(hit, 'melee', 'tiny')).toEqual([
					expect.objectContaining({ largestTargetSize: 'tiny' }),
				]);
			});
		});

		it('offers a tick against fear and charm on WIL saves, to allies within 6 spaces too (Leader of the Pack)', () => {
			const [rule] = creatureWith(withBoons(['Leader of the Pack'])).rules;

			expect(ticks(['Leader of the Pack'], { type: 'savingThrow', saveKey: 'will' })).toEqual([
				'Against fear and charm',
			]);
			expect(rule.allyReach()).toBe(6);
		});
	});
});
