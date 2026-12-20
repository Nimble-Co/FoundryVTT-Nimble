import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectNamed, type Json, readItem } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { changeNewEffect } from '../../../hooks/changeEffectOnCreate.js';
import { ChangeEffectRule } from '../../../models/rules/changeEffect.js';
import type { Moment } from '../../lastsUntil/momentReached.js';
import { passingRules } from '../passingRules.js';

const offerFreeUse = vi.fn(async (..._args: unknown[]) => true);

let UseItemFreeRule: new (data: never, options: never) => Json;

// tests/setup.ts loads the rules config, so the rule and its imports are cached before the mock
// below registers. Load a fresh copy that sees it.
beforeAll(async () => {
	vi.resetModules();
	vi.doMock('#utils/useItemFree/offerFreeUse.js', () => ({ offerFreeUse }));
	({ UseItemFreeRule } = (await import('../../../models/rules/useItemFree.js')) as never);
});

const STORMSHIFTER = 'packs/classFeatures/core/stormshifter';
const FEY = readItem(
	`${STORMSHIFTER}/stormshifter-subclasses/circle-of-sky-and-storm/creature-of-the-fey.json`,
);
const STORMBORN = readItem(`${STORMSHIFTER}/stormshifter-progression/stormborn-2.json`);
const ARCHDRUID = readItem(`${STORMSHIFTER}/stormshifter-progression/archdruid.json`);
const ACTOR_TRANSFORMS = {
	beastshift: `${STORMSHIFTER}/stormshifter-progression/beastshift.json`,
	'fearsome-beast': `${STORMSHIFTER}/direbeast-form/fearsome-beast.json`,
	'beast-of-the-pack': `${STORMSHIFTER}/direbeast-form/beast-of-the-pack.json`,
	'beast-of-nightmares': `${STORMSHIFTER}/direbeast-form/beast-of-nightmares.json`,
} as const;
type ActorTransformId = keyof typeof ACTOR_TRANSFORMS;
const ACTOR_TRANSFORM_IDS = Object.keys(ACTOR_TRANSFORMS) as ActorTransformId[];

const rulesOfType = (item: Json, type: string) =>
	(item.system.rules as Json[]).filter((rule) => rule.type === type);
const endsOf = (moments: Moment[]) => moments.map((moment) => moment.event);

/** A hero with the rules of these items, as Foundry gives them, in a Form with this identifier. */
function hero(items: Json[], { form = '', statuses = [] as string[] } = {}) {
	const actor = Object.create(Actor.prototype) as Json;
	const domain = new Set(form ? ['self:transformed', `self:form:${form}`] : []);
	Object.assign(actor, {
		type: 'character',
		uuid: 'Actor.tessa',
		name: 'Tessa',
		statuses: new Set(statuses),
		getDomain: () => domain,
	});
	actor.rules = items.flatMap((item) =>
		(item.system.rules as Json[]).flatMap((source) => {
			const Rule =
				source.type === 'changeEffect'
					? ChangeEffectRule
					: source.type === 'useItemFree'
						? UseItemFreeRule
						: null;
			if (!Rule) return [];
			const rule = new (Rule as never as new (data: never, options: never) => Json)(
				source as never,
				{ strict: false } as never,
			);
			const parent = {
				actor,
				isEmbedded: true,
				name: item.name,
				img: item.img,
				uuid: `Actor.tessa.Item.${item._id}`,
				getDomain: () => new Set(),
			};
			Object.defineProperty(rule, 'parent', { value: parent, configurable: true });
			Object.assign(rule, source, { predicate: new Predicate((source.predicate ?? {}) as never) });
			return [rule];
		}),
	);
	return actor;
}

/** The effect that the form item makes on the hero, as its use gives it: its origin is that item. */
function madeEffect(actor: Json, form: ActorTransformId, name?: string) {
	const item = readItem(ACTOR_TRANSFORMS[form]);
	const effect = structuredClone(effectNamed(item, name ?? item.name));
	return {
		parent: actor,
		origin: `Actor.tessa.Item.${form}`,
		name: effect.name,
		system: { lastsUntil: effect.system.lastsUntil as Moment[] },
		updateSource: vi.fn(),
	};
}

/** The ends of the new effect after the Change Effect rules of the hero. */
function endsAfter(effect: ReturnType<typeof madeEffect>) {
	changeNewEffect(effect);
	const changed = effect.updateSource.mock.calls[0]?.[0]?.['system.lastsUntil'] as
		| Moment[]
		| undefined;
	return endsOf(changed ?? effect.system.lastsUntil);
}

/** The free uses that the hero's rules offer for these events, as the form events reach them. */
async function offersFor(actor: Json, events: string[], startedActorTransform?: string) {
	offerFreeUse.mockClear();
	const host = { moment: { key: 'once:end', heading: { key: 'x' } } };
	for (const rule of passingRules(actor as never) as Json[]) {
		await rule.onActorTransformEvent?.({
			actor,
			events,
			host,
			...(startedActorTransform ? { startedActorTransform } : {}),
		});
	}
	return offerFreeUse.mock.calls.map(([offer, offerHost]) => ({
		feature: (offer as Json).free.reason.data.feature,
		spellTiers: (offer as Json).spellTiers,
		free: (offer as Json).free,
		host: offerHost,
	}));
}

beforeEach(() => {
	vi.stubGlobal('fromUuidSync', (uuid: string) => {
		const form = ACTOR_TRANSFORM_IDS.find((id) => uuid === `Actor.tessa.Item.${id}`);
		return form
			? Object.assign(Object.create(Item.prototype), { identifier: form, system: {} })
			: null;
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('Creature of the Fey', () => {
	it('changes only the form effect of each of the four Beastshift forms, by name', () => {
		expect(
			rulesOfType(FEY, 'changeEffect').map(({ itemIdentifier, effectName, removeMoments }) => ({
				itemIdentifier,
				effectName,
				removeMoments,
			})),
		).toEqual([
			{ itemIdentifier: 'beastshift', effectName: 'Beastshift', removeMoments: ['castSpell'] },
			{
				itemIdentifier: 'fearsome-beast',
				effectName: 'Fearsome Beast',
				removeMoments: ['castSpell'],
			},
			{
				itemIdentifier: 'beast-of-the-pack',
				effectName: 'Beast of the Pack',
				removeMoments: ['castSpell'],
			},
			{
				itemIdentifier: 'beast-of-nightmares',
				effectName: 'Beast of Nightmares',
				removeMoments: ['castSpell'],
			},
		]);
	});

	it.each(ACTOR_TRANSFORM_IDS)(
		'lets %s go on through a spell, and keeps its other ends',
		(form) => {
			expect(endsAfter(madeEffect(hero([FEY]), form))).toEqual(['zeroHp', 'takeDamage']);
		},
	);

	it('does not change Silent But Deadly', () => {
		expect(endsAfter(madeEffect(hero([FEY]), 'beast-of-nightmares', 'Silent But Deadly'))).toEqual([
			'attack',
		]);
	});

	it('a hero with no Creature of the Fey, as a Fang & Claw hero, still ends the form with a spell', () => {
		expect(endsAfter(madeEffect(hero([]), 'fearsome-beast'))).toEqual([
			'zeroHp',
			'castSpell',
			'takeDamage',
		]);
	});
});

describe('Stormborn (2)', () => {
	it('keeps its maximum damage for a Beastshift charge', () => {
		expect(rulesOfType(STORMBORN, 'maxDamage')).toEqual([
			expect.objectContaining({ chargePoolIdentifier: 'beastshift', schools: ['wind'] }),
		]);
	});

	const cantrip = expect.objectContaining({
		feature: 'Stormborn (2)',
		spellTiers: { lowest: 0, highest: 0 },
		host: { moment: expect.objectContaining({ key: 'once:end' }) },
	});

	it.each(ACTOR_TRANSFORM_IDS)(
		'End transformation on %s offers one free cantrip as a button',
		async (form) => {
			const offers = await offersFor(hero([STORMBORN], { form }), [
				'onReturnToNormal',
				'onEndTransformation',
			]);

			expect(offers).toEqual([cantrip]);
		},
	);

	it.each(ACTOR_TRANSFORM_IDS)(
		'every other end of %s (a spell cast, 0 HP, the effect deleted) offers it too',
		async (form) => {
			expect(await offersFor(hero([STORMBORN], { form }), ['onReturnToNormal'])).toEqual([cantrip]);
		},
	);

	it('offers nothing when the form changes, as Beastshift does not end', async () => {
		const tessa = hero([STORMBORN], { form: 'fearsome-beast' });

		expect(await offersFor(tessa, ['onChangeForm'], 'next')).toEqual([]);
	});

	it('offers nothing for a manual owl form or a homebrew form', async () => {
		const ends = ['onReturnToNormal', 'onEndTransformation'];

		expect(await offersFor(hero([STORMBORN], { form: '' }), ends)).toEqual([]);
		expect(await offersFor(hero([STORMBORN], { form: 'proof-wolf-form' }), ends)).toEqual([]);
	});
});

describe('Archdruid', () => {
	it('has a 1/encounter pool that refills at the start and the end of each encounter', () => {
		expect(rulesOfType(ARCHDRUID, 'chargePool')).toEqual([
			expect.objectContaining({
				identifier: 'archdruid',
				max: '1',
				initial: 'max',
				recoveries: [
					{ trigger: 'encounterStart', mode: 'refresh', value: '1' },
					{ trigger: 'encounterEnd', mode: 'refresh', value: '1' },
				],
			}),
		]);
	});

	it.each(ACTOR_TRANSFORM_IDS)(
		'%s: a start, a change and an end each offer a spell from a cantrip to tier 4, free, from the pool',
		async (form) => {
			const tessa = hero([ARCHDRUID], { form });
			const spell = {
				feature: 'Archdruid',
				spellTiers: { lowest: 0, highest: 4 },
				free: expect.objectContaining({
					of: ['uses', 'mana'],
					chargePool: 'archdruid',
					highestTier: 4,
					upcast: true,
				}),
			};

			const start = await offersFor(tessa, ['onTransform'], 'started-form');
			const change = await offersFor(tessa, ['onChangeForm'], 'changed-form');
			const end = await offersFor(tessa, ['onReturnToNormal', 'onEndTransformation']);

			expect(start).toEqual([expect.objectContaining(spell)]);
			expect(start[0].free.sparesForm).toBe('started-form');
			expect(change[0].free.sparesForm).toBe('changed-form');
			expect(end).toEqual([expect.objectContaining(spell)]);
			expect(end[0].free.sparesForm).toBeUndefined();
		},
	);

	it('offers nothing for a manual owl form or a homebrew form', async () => {
		expect(await offersFor(hero([ARCHDRUID], { form: '' }), ['onTransform'], 'f')).toEqual([]);
		expect(
			await offersFor(hero([ARCHDRUID], { form: 'proof-wolf-form' }), ['onTransform'], 'f'),
		).toEqual([]);
	});

	it('still offers the spell to a Dying hero at 0 HP', async () => {
		const tessa = hero([ARCHDRUID], { form: 'fearsome-beast', statuses: ['dying'] });

		expect(await offersFor(tessa, ['onReturnToNormal'])).toHaveLength(1);
	});

	it('End transformation with both features puts both choices on the card of that end', async () => {
		const offers = await offersFor(hero([STORMBORN, ARCHDRUID], { form: 'beastshift' }), [
			'onReturnToNormal',
			'onEndTransformation',
		]);

		expect(offers.map(({ feature }) => feature).sort()).toEqual(['Archdruid', 'Stormborn (2)']);
		expect(new Set(offers.map(({ host }) => JSON.stringify(host))).size).toBe(1);
	});
});
