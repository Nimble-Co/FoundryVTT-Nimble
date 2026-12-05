import { afterEach, describe, expect, it, vi } from 'vitest';
import { systemHookName } from '#system';
import { standInCreature, standInOwl } from '../../../../tests/fixtures/transformation.js';
import { effectCardOption } from '../../damage/damageCard.js';
import { currentForm } from '../currentForm.js';
import { endTransformation, repairTransformation } from '../endTransformation.js';
import { formEndings } from '../formEndings.js';
import { startTransformation } from '../startTransformation.js';

const FORM_EVENT = systemHookName('formEvent');

interface StandInRule {
	label: string;
	test(): boolean;
}

/** Tessa with a rule of her own, and a rule that her Form gives: it goes away with the Form. */
function tessaWithRules({ ownPasses = true } = {}) {
	const tessa = standInCreature({ name: 'Tessa' });
	const formsSeen: (string | null)[] = [];
	const own: StandInRule = {
		label: 'own',
		test: () => {
			formsSeen.push(currentForm(tessa)?.name ?? null);
			return ownPasses;
		},
	};
	const fromForm: StandInRule = { label: 'fromForm', test: () => true };
	Object.defineProperty(tessa, 'rules', {
		get: () => (currentForm(tessa) ? [own, fromForm] : [own]),
	});
	return { tessa, own, fromForm, formsSeen };
}

/** What each formEvent hook was given: the events, the labels of the rules, and the host. */
const sent = () =>
	vi
		.mocked(Hooks.callAll)
		.mock.calls.filter(([name]) => name === FORM_EVENT)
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
		const { tessa, formsSeen } = tessaWithRules();

		await startTransformation(tessa, {
			creature: standInOwl(),
			options: effectCardOption('card1'),
		});

		expect(sent()).toEqual([
			{ events: ['onTransform'], rules: ['own', 'fromForm'], host: { cardId: 'card1' } },
		]);
		expect(formsSeen).toEqual(['Owl']);
	});

	it('a start and a change name the Form that they start, and an end names none', async () => {
		const { tessa } = tessaWithRules();
		const started = () =>
			vi
				.mocked(Hooks.callAll)
				.mock.calls.filter(([name]) => name === FORM_EVENT)
				.map(([, payload]) => (payload as unknown as { startedForm?: string }).startedForm);

		await startTransformation(tessa, { creature: standInOwl() });
		const owl = currentForm(tessa)?.effectId;
		await startTransformation(tessa, { creature: standInOwl({ name: 'Rat' }), change: true });
		const rat = currentForm(tessa)?.effectId;
		await endTransformation(tessa, { byEndTransformation: true });

		expect(owl).toBeTruthy();
		expect(started()).toEqual([owl, rat, undefined]);
	});

	it('a change sends only You change form', async () => {
		const { tessa } = tessaWithRules();
		await startTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();

		await startTransformation(tessa, { creature: standInOwl({ name: 'Rat' }), change: true });

		expect(sent().map(({ events }) => events)).toEqual([['onChangeForm']]);
	});

	it('End transformation sends You return to your normal form and You use End transformation', async () => {
		const { tessa, formsSeen } = tessaWithRules();
		await startTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();
		formsSeen.length = 0;

		await endTransformation(tessa, { byEndTransformation: true });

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
		expect(formsSeen, 'the conditions read the Form that ends').toEqual(['Owl']);
	});

	it('an end from outside reaches the rules of the Form once, on the card that caused it', async () => {
		const { tessa } = tessaWithRules();
		await startTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();
		const formId = currentForm(tessa)?.effectId ?? '';

		// As the delete hook does, before core deletes the effect.
		formEndings.note(tessa as never, formId, { cardId: 'ended1' });
		await tessa.deleteEmbeddedDocuments('ActiveEffect', [formId]);
		await repairTransformation(tessa);
		await repairTransformation(tessa);

		expect(sent()).toEqual([
			{ events: ['onReturnToNormal'], rules: ['own', 'fromForm'], host: { cardId: 'ended1' } },
		]);
	});

	it('an end that was not seen, finished at a repair, sends nothing', async () => {
		const { tessa } = tessaWithRules();
		await startTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();

		tessa.effects.splice(0);
		await repairTransformation(tessa);

		expect(sent()).toEqual([]);
	});

	it("a change that fails returns the creature to its normal form, and says so to the old Form's rules", async () => {
		const { tessa } = tessaWithRules();
		await startTransformation(tessa, { creature: standInOwl() });
		vi.mocked(Hooks.callAll).mockClear();
		const create = tessa.createEmbeddedDocuments;
		tessa.createEmbeddedDocuments = async (type, data, options) => {
			if (type === 'ActiveEffect') throw new Error('The server refused it');
			return create(type, data, options);
		};
		vi.spyOn(console, 'error').mockImplementation(() => undefined);

		await startTransformation(tessa, { creature: standInOwl({ name: 'Rat' }), change: true });

		expect(sent().map(({ events, rules }) => [events, rules])).toEqual([
			[['onReturnToNormal'], ['own', 'fromForm']],
		]);
	});

	it('sends no event to a rule that does not pass', async () => {
		const { tessa } = tessaWithRules({ ownPasses: false });

		await startTransformation(tessa, { creature: standInOwl() });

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

		expect(await startTransformation(tessa, { creature: standInOwl() })).toBe('notStarted');
		expect(sent()).toEqual([]);
	});
});
