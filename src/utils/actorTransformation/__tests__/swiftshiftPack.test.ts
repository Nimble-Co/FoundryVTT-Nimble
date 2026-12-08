import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UseItemNode } from '#types/effectTree.d.ts';
import { actorTransformFromItem } from '../../../../tests/fixtures/actorTransformation.js';
import { type Json, readItem } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { pickStepItem, useItemStepDependencies } from '../../useItemStep/pickStepItem.js';
import { passingRules } from '../passingRules.js';

const offerFreeUse = vi.fn(async (..._args: unknown[]) => true);
const findInitiativeCard = vi.fn(async () => ({ id: 'initiative-card' }));

let UseItemFreeRule: new (data: never, options: never) => Json;

// tests/setup.ts loads the rules config, so the rule and its imports are cached before the mocks
// below register. Load a fresh copy that sees them.
beforeAll(async () => {
	vi.resetModules();
	vi.doMock('#utils/useItemFree/offerFreeUse.js', () => ({ offerFreeUse }));
	vi.doMock('#utils/movement/findInitiativeCard.js', () => ({ findInitiativeCard }));
	({ UseItemFreeRule } = (await import('../../../models/rules/useItemFree.js')) as never);
});

const SWIFTSHIFT = readItem(
	'packs/classFeatures/core/stormshifter/stormshifter-subclasses/circle-of-fang-and-claw/swiftshift.json',
);
const ACTOR_TRANSFORMS = [
	'beastshift',
	'fearsome-beast',
	'beast-of-the-pack',
	'beast-of-nightmares',
];
const DIREBEASTS = ACTOR_TRANSFORMS.slice(1);

const rulesOfType = (type: string) =>
	(SWIFTSHIFT.system.rules as Json[]).filter((rule) => rule.type === type);

/** A Fang & Claw hero who knows these forms and is in `form` (the identifier of its item). */
function hero({ knows = ACTOR_TRANSFORMS, form = '' } = {}) {
	const actor = Object.create(Actor.prototype) as Json;
	const domain = new Set(form ? ['self:transformed', `self:form:${form}`] : []);
	Object.assign(actor, {
		type: 'character',
		uuid: 'Actor.kira',
		name: 'Kira',
		statuses: new Set(),
		getDomain: () => domain,
		items: knows.map((identifier) => ({
			id: identifier,
			uuid: `Actor.kira.Item.${identifier}`,
			name: identifier,
			img: null,
			type: 'feature',
			flags: {},
			system: { identifier, featureType: 'class' },
		})),
		effects: form ? [actorTransformFromItem(form)] : [],
	});
	actor.rules = rulesOfType('useItemFree').map((source) => {
		const rule = new UseItemFreeRule(source as never, { strict: false } as never);
		const parent = {
			actor,
			isEmbedded: true,
			name: 'Swiftshift',
			img: SWIFTSHIFT.img,
			uuid: 'Actor.kira.Item.swiftshift',
			getDomain: () => new Set(),
		};
		Object.defineProperty(rule, 'parent', { value: parent, configurable: true });
		Object.assign(rule, source, { predicate: new Predicate((source.predicate ?? {}) as never) });
		return rule;
	});
	return actor;
}

const actorTransformItem = (identifier: string) => ({ identifier, system: { identifier } });

/** The free use that the normal button of this form item gets now. */
function normalUse(actor: Json, identifier: string) {
	for (const rule of actor.rules as Json[]) {
		const free = rule.freeNormalUse(actorTransformItem(identifier));
		if (free) return free;
	}
	return null;
}

beforeEach(() => {
	offerFreeUse.mockClear();
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Swiftshift on Initiative', () => {
	async function initiative(actor: Json) {
		for (const rule of passingRules(actor as never) as Json[]) {
			await rule.onInitiativeRolled?.({ actor, combatant: { actor }, rollId: 'r1' });
		}
		return offerFreeUse.mock.calls.map(([offer, host]) => ({ offer: offer as Json, host }));
	}

	it('puts one button on the Initiative card for the forms the hero knows, free and with no temp HP', async () => {
		const [{ offer, host }, ...more] = await initiative(
			hero({ knows: ['beastshift', 'fearsome-beast'] }),
		);

		expect(more).toEqual([]);
		expect(host).toEqual({ cardId: 'initiative-card' });
		expect(offer.items.map((item: Json) => item.identifier)).toEqual([
			'beastshift',
			'fearsome-beast',
		]);
		expect(offer.free).toMatchObject({ of: ['uses'], noTempHp: true });
		expect(offer.choice).toMatchObject({ name: 'swiftshift' });
		expect(offer.text).toBe('Beastshift for free. You gain no temp HP.');
	});

	it('shares one choice with a move for free up to the Speed', () => {
		expect(rulesOfType('freeMove')).toEqual([
			expect.objectContaining({
				trigger: 'onInitiativeRolled',
				kind: 'free',
				distance: '@speed',
				recipient: 'self',
				chooseOne: 'swiftshift',
			}),
		]);
	});
});

describe('Swiftshift free change', () => {
	it.each(DIREBEASTS)(
		'in %s, the normal button of a different Direbeast is free, with no new temp HP',
		(form) => {
			const kira = hero({ form });

			for (const other of DIREBEASTS.filter((each) => each !== form)) {
				expect(normalUse(kira, other)).toMatchObject({
					of: ['uses'],
					noTempHp: true,
					reason: { key: 'NIMBLE.rules.useItemFree.normalLine', data: { feature: 'Swiftshift' } },
				});
			}
		},
	);

	it('the same form again, a change from Beastshift, and a change from the normal form cost as normal', () => {
		expect(normalUse(hero({ form: 'fearsome-beast' }), 'fearsome-beast')).toBeNull();
		expect(normalUse(hero({ form: 'beastshift' }), 'fearsome-beast')).toBeNull();
		expect(normalUse(hero(), 'fearsome-beast')).toBeNull();
	});

	it('a manual or homebrew form costs as normal', () => {
		expect(normalUse(hero({ form: 'proof-wolf-form' }), 'fearsome-beast')).toBeNull();
	});
});

describe('Swiftshift reaction', () => {
	const step = () => (SWIFTSHIFT.system.activation.effects as UseItemNode[])[0];

	it('keeps its 1 action and 1 mana, and uses a Direbeast free of the action and its charge, with its temp HP', () => {
		expect(SWIFTSHIFT.system.activation.cost).toMatchObject({ type: 'action', quantity: 1 });
		expect(rulesOfType('resourceCost')).toEqual([
			expect.objectContaining({ kind: 'mana', amount: '1' }),
		]);
		expect(step()).toMatchObject({
			type: 'useItem',
			when: 'beforeCard',
			freeOf: ['action', 'uses'],
			noTempHp: false,
			notCurrentForm: true,
		});
		expect(step().items.map((item) => item.identifier)).toEqual(DIREBEASTS);
	});

	it('offers only the other Direbeasts that the hero knows', async () => {
		const choose = vi
			.spyOn(useItemStepDependencies, 'chooseStepItem')
			.mockImplementation(async (_source, items) => items[0] ?? null);
		const kira = hero({ knows: ACTOR_TRANSFORMS, form: 'fearsome-beast' });
		const source = { uuid: 'Actor.kira.Item.swiftshift', name: 'Swiftshift', actor: kira };

		await pickStepItem(source as never, step(), []);
		const onlyPack = hero({
			knows: ['fearsome-beast', 'beast-of-the-pack'],
			form: 'fearsome-beast',
		});
		const picked = await pickStepItem({ ...source, actor: onlyPack } as never, step(), []);

		expect(choose.mock.calls[0][1].map((item) => item.system?.identifier)).toEqual([
			'beast-of-the-pack',
			'beast-of-nightmares',
		]);
		expect(choose).toHaveBeenCalledOnce();
		expect(picked?.system?.identifier).toBe('beast-of-the-pack');
	});
});
