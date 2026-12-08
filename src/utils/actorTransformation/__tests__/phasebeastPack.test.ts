import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { systemHookName } from '#system';
import type { Json } from '../../../../tests/fixtures/packContent.js';

const offers: { input: Json; host: unknown }[] = [];
vi.mock('../../movement/postMovementOfferCard.js', () => ({
	postMovementOfferCard: async () => ({ id: 'card' }),
	offerMovement: async (input: Json, host: unknown) => {
		offers.push({ input, host });
		return true;
	},
}));
vi.mock('../../movement/findActorToken.js', () => ({
	findActorToken: () => ({ id: 'tessaToken', uuid: 'Scene.s.Token.tessaToken' }),
}));
vi.mock('../../../settings/automationSettings.js', async (importOriginal) => ({
	...(await importOriginal<object>()),
	isMovementOffersAutomationEnabled: () => true,
}));

const ACTOR_TRANSFORM_EVENT = systemHookName('actorTransformEvent');
const STORMSHIFTER = 'packs/classFeatures/core/stormshifter';
const ACTOR_TRANSFORMS = {
	'Fearsome Beast': `${STORMSHIFTER}/direbeast-form/fearsome-beast.json`,
	'Beast of the Pack': `${STORMSHIFTER}/direbeast-form/beast-of-the-pack.json`,
	'Beast of Nightmares': `${STORMSHIFTER}/direbeast-form/beast-of-nightmares.json`,
} as const;
type ActorTransformName = keyof typeof ACTOR_TRANSFORMS;
const BOONS = {
	Phasebeast: `${STORMSHIFTER}/chimeric-boon/phasebeast.json`,
	Climber: `${STORMSHIFTER}/chimeric-boon/climber.json`,
} as const;
type BoonName = keyof typeof BOONS;

// tests/setup.ts loads the rules config, so the rules and their imports are cached before the
// mocks above register. Load fresh copies that see them.
let modules: {
	RULE_CLASSES: Json;
	Predicate: new (source: object) => unknown;
	packs: typeof import('../../../../tests/fixtures/packContent.js');
	fixtures: typeof import('../../../../tests/fixtures/actorTransformation.js');
	actorTransformWithEffect: typeof import('../actorTransformWithEffect.js').actorTransformWithEffect;
	endActorTransformation: typeof import('../endActorTransformation.js').endActorTransformation;
	repairActorTransformation: typeof import('../endActorTransformation.js').repairActorTransformation;
	currentActorTransform: typeof import('../currentActorTransform.js').currentActorTransform;
	actorTransformEndings: typeof import('../actorTransformEndings.js').actorTransformEndings;
};

beforeAll(async () => {
	vi.resetModules();
	const ends = await import('../endActorTransformation.js');
	modules = {
		RULE_CLASSES: (await import('../../../config/ruleClasses.js')).RULE_CLASSES as Json,
		Predicate: (await import('../../../etc/Predicate.js')).Predicate as never,
		packs: await import('../../../../tests/fixtures/packContent.js'),
		fixtures: await import('../../../../tests/fixtures/actorTransformation.js'),
		actorTransformWithEffect: (await import('../actorTransformWithEffect.js'))
			.actorTransformWithEffect,
		endActorTransformation: ends.endActorTransformation,
		repairActorTransformation: ends.repairActorTransformation,
		currentActorTransform: (await import('../currentActorTransform.js')).currentActorTransform,
		actorTransformEndings: (await import('../actorTransformEndings.js')).actorTransformEndings,
	};
});

afterEach(() => {
	offers.length = 0;
	vi.mocked(Hooks.callAll).mockClear();
});

/** The rules of the effects on the creature, as Foundry gives an actor the rules of its effects. */
function rulesOf(tessa: Json): Json[] {
	const { RULE_CLASSES, Predicate } = modules;
	return (tessa.effects as Json[]).flatMap((effect) =>
		((effect.system.rules ?? []) as Json[]).map((source) => {
			const rule = new RULE_CLASSES[source.type](source, { strict: false });
			const parent = { documentName: 'ActiveEffect', target: tessa, parent: tessa, ...effect };
			Object.defineProperty(rule, 'parent', { value: parent, configurable: true });
			Object.assign(rule, source, { disabled: false, predicate: new Predicate(source.predicate) });
			return rule;
		}),
	);
}

/** A Stormshifter who knows these boons. */
async function knowing(known: BoonName[], hp = 20) {
	const { standInCreature } = modules.fixtures;
	const tessa = standInCreature({
		name: 'Tessa',
		system: { attributes: { hp: { value: hp, max: 20, temp: 0 }, movement: { walk: 6 } } },
	}) as Json;
	Object.setPrototypeOf(tessa, Actor.prototype);
	Object.defineProperty(tessa, 'rules', { get: () => rulesOf(tessa) });
	Object.assign(tessa, {
		isOwner: true,
		pack: null,
		statuses: new Set(hp === 0 ? ['dying'] : []),
		getDomain: () => new Set<string>(),
	});
	const sources = known.map((name) => modules.packs.readItem(BOONS[name]));
	const made = await tessa.createEmbeddedDocuments('Item', sources);
	made.forEach((item: Json, index: number) => {
		Object.assign(item, {
			uuid: `Actor.Tessa.Item.${item.id}`,
			toObject: () => structuredClone(sources[index]),
		});
	});
	return tessa;
}

/** Starts a Direbeast form with these chosen boons, or changes to it. */
async function shift(tessa: Json, form: ActorTransformName, chosen: BoonName[]) {
	const data = structuredClone(
		modules.packs.effectNamed(modules.packs.readItem(ACTOR_TRANSFORMS[form]), form),
	);
	data.system.transformation.features.chosen = chosen.map(
		(name) => (tessa.items as Json[]).find((item) => item.name === name)?.uuid,
	);
	await modules.actorTransformWithEffect(tessa as never, data.system.transformation, data, {
		userUuid: tessa.uuid,
		identifier: form.slugify({ strict: true }),
	});
}

/** Hands each form event to its rules, as the rule dispatch does, and gives the offers it made. */
async function offersOfEvents() {
	const sent = vi
		.mocked(Hooks.callAll)
		.mock.calls.filter(([name]) => name === ACTOR_TRANSFORM_EVENT);
	for (const [, payload] of sent) {
		const { rules } = payload as unknown as { rules: Json[] };
		for (const rule of rules) await rule.onActorTransformEvent?.(payload);
	}
	vi.mocked(Hooks.callAll).mockClear();
	const made = offers.map(({ input }) => ({ reason: input.reason.key, node: input.node }));
	offers.length = 0;
	return made;
}

const teleport = (event: string) => ({
	reason: `NIMBLE.rules.freeMove.reasons.${event}`,
	node: expect.objectContaining({ kind: 'teleport', distance: '6', sightOnly: true }),
});

describe('Phasebeast', () => {
	it.each(Object.keys(ACTOR_TRANSFORMS) as ActorTransformName[])(
		'offers a teleport up to 6, only to places Tessa can see, when she shifts into %s and when she shifts back',
		async (form) => {
			const tessa = await knowing(['Phasebeast']);

			await shift(tessa, form, ['Phasebeast']);
			expect(await offersOfEvents()).toEqual([teleport('onTransform')]);

			await modules.endActorTransformation(tessa as never, { byEndActorTransformation: true });
			expect(await offersOfEvents()).toEqual([teleport('onReturnToNormal')]);
			expect(modules.currentActorTransform(tessa)).toBeNull();
		},
	);

	it('offers it once when the Form ends from outside, as damage ends it, also to a Dying hero at 0 HP', async () => {
		const tessa = await knowing(['Phasebeast'], 0);
		await shift(tessa, 'Fearsome Beast', ['Phasebeast']);
		await offersOfEvents();
		const formId = modules.currentActorTransform(tessa)?.effectId ?? '';

		// As the delete hook does, before core deletes the effect.
		modules.actorTransformEndings.note(tessa as never, formId, { cardId: 'damage1' });
		await tessa.deleteEmbeddedDocuments('ActiveEffect', [formId]);
		await modules.repairActorTransformation(tessa as never);
		await modules.repairActorTransformation(tessa as never);

		expect(await offersOfEvents()).toEqual([teleport('onReturnToNormal')]);
	});

	it('offers nothing on a change of form, also when the new form has Phasebeast', async () => {
		const tessa = await knowing(['Phasebeast']);
		await shift(tessa, 'Fearsome Beast', ['Phasebeast']);
		await offersOfEvents();

		await shift(tessa, 'Beast of the Pack', ['Phasebeast']);

		expect(await offersOfEvents()).toEqual([]);
		expect(modules.currentActorTransform(tessa)?.name).toBe('Beast of the Pack');
	});

	it('offers nothing when Phasebeast is only known, and not chosen for the Form', async () => {
		const tessa = await knowing(['Phasebeast', 'Climber']);

		await shift(tessa, 'Fearsome Beast', ['Climber']);
		await modules.endActorTransformation(tessa as never, { byEndActorTransformation: true });

		expect(await offersOfEvents()).toEqual([]);
	});
});
