import { afterEach, describe, expect, it, vi } from 'vitest';
import { systemHookName } from '#system';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/actorTransformation.js';
import { effectCardOption } from '../../damage/damageCard.js';
import { actorTransformEndings } from '../actorTransformEndings.js';
import { currentActorTransform } from '../currentActorTransform.js';
import { endActorTransformation, repairActorTransformation } from '../endActorTransformation.js';
import { startActorTransformation } from '../startActorTransformation.js';

const ACTOR_TRANSFORM_EVENT = systemHookName('actorTransformEvent');

interface StandInRule {
	label: string;
	test(): boolean;
}

/** Tessa with a rule of her own, and a rule that her Form gives: it goes away with the Form. */
function tessaWithRules({ ownPasses = true } = {}) {
	const tessa = standInCreature({ name: 'Tessa' });
	const actorTransformsSeen: (string | null)[] = [];
	const own: StandInRule = {
		label: 'own',
		test: () => {
			actorTransformsSeen.push(currentActorTransform(tessa)?.name ?? null);
			return ownPasses;
		},
	};
	const fromActorTransform: StandInRule = { label: 'fromForm', test: () => true };
	Object.defineProperty(tessa, 'rules', {
		get: () => (currentActorTransform(tessa) ? [own, fromActorTransform] : [own]),
	});
	return { tessa, own, fromActorTransform, actorTransformsSeen };
}

/** What each actorTransformEvent hook was given: the events, the labels of the rules, and the host. */
const sent = () =>
	vi
		.mocked(Hooks.callAll)
		.mock.calls.filter(([name]) => name === ACTOR_TRANSFORM_EVENT)
		.map(([, payload]) => {
			const { events, rules, host } = payload as unknown as {
				events: string[];
				rules: StandInRule[];
				host: unknown;
			};
			return { events, rules: rules.map(({ label }) => label), host };
		});

afterEach(() => {
	vi.mocked(Hooks.callAll).mockClear();
});

describe('the events of a Form', () => {
	it('a first start sends only You transform, to the rules that pass with the new Form', async () => {
		const { tessa, actorTransformsSeen } = tessaWithRules();

		await startActorTransformation(tessa, {
			creature: standInOwl(),
			options: effectCardOption('card1'),
		});

		expect(sent()).toEqual([
			{ events: ['onTransform'], rules: ['own', 'fromForm'], host: { cardId: 'card1' } },
		]);
		expect(actorTransformsSeen).toEqual(['Owl']);
	});

	it('a start and a change name the Form that they start, and an end names none', async () => {
		const { tessa } = tessaWithRules();
		const started = () =>
			vi
				.mocked(Hooks.callAll)
				.mock.calls.filter(([name]) => name === ACTOR_TRANSFORM_EVENT)
				.map(
					([, payload]) =>
						(payload as unknown as { startedActorTransform?: string }).startedActorTransform,
				);

		await startActorTransformation(tessa, { creature: standInOwl() });
		const owl = currentActorTransform(tessa)?.effectId;
		await startActorTransformation(tessa, { creature: standInOwl({ name: 'Rat' }), change: true });
		const rat = currentActorTransform(tessa)?.effectId;
		await endActorTransformation(tessa, { byEndActorTransformation: true });

		expect(owl).toBeTruthy();
		expect(started()).toEqual([owl, rat, undefined]);
	});

	it('a change sends only You change form', async () => {
		const { tessa } = tessaWithRules();
		await startActorTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();

		await startActorTransformation(tessa, { creature: standInOwl({ name: 'Rat' }), change: true });

		expect(sent().map(({ events }) => events)).toEqual([['onChangeForm']]);
	});

	it('End transformation sends You return to your normal form and You use End transformation', async () => {
		const { tessa, actorTransformsSeen } = tessaWithRules();
		await startActorTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();
		actorTransformsSeen.length = 0;

		await endActorTransformation(tessa, { byEndActorTransformation: true });

		expect(sent()).toEqual([
			{
				events: ['onReturnToNormal', 'onEndTransformation'],
				rules: ['own', 'fromForm'],
				host: {
					moment: {
						key: expect.stringMatching(/^once:/),
						heading: {
							key: 'NIMBLE.transformation.events.heading.onEndTransformation',
							data: { name: 'Tessa' },
						},
					},
				},
			},
		]);
		expect(actorTransformsSeen, 'the conditions read the Form that ends').toEqual(['Owl']);
	});

	it('an end from outside reaches the rules of the Form once, on the card that caused it', async () => {
		const { tessa } = tessaWithRules();
		await startActorTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();
		const formId = currentActorTransform(tessa)?.effectId ?? '';

		// As the delete hook does, before core deletes the effect.
		actorTransformEndings.note(tessa as never, formId, { cardId: 'ended1' });
		await tessa.deleteEmbeddedDocuments('ActiveEffect', [formId]);
		await repairActorTransformation(tessa);
		await repairActorTransformation(tessa);

		expect(sent()).toEqual([
			{ events: ['onReturnToNormal'], rules: ['own', 'fromForm'], host: { cardId: 'ended1' } },
		]);
	});

	it('an end that was not seen, finished at a repair, sends nothing', async () => {
		const { tessa } = tessaWithRules();
		await startActorTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();

		tessa.effects.splice(0);
		await repairActorTransformation(tessa);

		expect(sent()).toEqual([]);
	});

	it("a change that fails returns the creature to its normal form, and says so to the old Form's rules", async () => {
		const { tessa } = tessaWithRules();
		await startActorTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();
		const create = tessa.createEmbeddedDocuments;
		tessa.createEmbeddedDocuments = async (type, data, options) => {
			if (type === 'ActiveEffect') throw new Error('The server refused it');
			return create(type, data, options);
		};
		vi.spyOn(console, 'error').mockImplementation(() => undefined);

		await startActorTransformation(tessa, { creature: standInOwl({ name: 'Rat' }), change: true });

		expect(sent().map(({ events, rules }) => [events, rules])).toEqual([
			[['onReturnToNormal'], ['own', 'fromForm']],
		]);
	});

	it('sends no event to a rule that does not pass', async () => {
		const { tessa } = tessaWithRules({ ownPasses: false });

		await startActorTransformation(tessa, { creature: standInOwl() });

		expect(sent().map(({ rules }) => rules)).toEqual([['fromForm']]);
	});

	it('sends nothing when the Form does not start', async () => {
		const { tessa } = tessaWithRules();
		const create = tessa.createEmbeddedDocuments;
		tessa.createEmbeddedDocuments = async (type, data, options) => {
			if (type === 'ActiveEffect') throw new Error('The server refused it');
			return create(type, data, options);
		};
		vi.spyOn(console, 'error').mockImplementation(() => undefined);

		expect(await startActorTransformation(tessa, { creature: standInOwl() })).toBe('notStarted');
		expect(sent()).toEqual([]);
	});
});
