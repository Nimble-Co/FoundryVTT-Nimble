import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

import { PredicateField } from '../../../../models/fields/PredicateField.js';
import SchemaFieldRenderer from '../SchemaFieldRenderer.svelte';

vi.stubGlobal('fromUuidSync', () => null);

// HTMLProseMirrorElement.create is mocked in tests/mocks/foundry.ts; return a
// real DOM node so onMount's `replaceWith` doesn't throw.
const proseMirrorMock = foundry.applications.elements.HTMLProseMirrorElement
	.create as unknown as ReturnType<typeof vi.fn>;
proseMirrorMock.mockImplementation(() => document.createElement('div'));

const noop = () => {};

const { fields } = foundry.data;

describe('SchemaFieldRenderer dispatch table', () => {
	it('widget=formula → mounts <FormulaInput>', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: 'formula',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: '@level',
			parentData: {},
			name: 'value',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-formula-input')).toBeTruthy();
		expect(container.querySelector('.nimble-formula-input--dice')).toBeFalsy();
	});

	it('widget=diceFormula → mounts <FormulaInput dice>', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: 'diceFormula',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: '1d6',
			parentData: {},
			name: 'value',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-formula-input--dice')).toBeTruthy();
	});

	it('widget=documentUuid → mounts <DocumentPicker>', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: 'documentUuid',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: '',
			parentData: {},
			name: 'uuid',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-document-picker')).toBeTruthy();
	});

	it('widget=templateString → mounts a hinted text input', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: 'templateString',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'rolled {value}',
			parentData: {},
			name: 'message',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-template-string-input')).toBeTruthy();
	});

	it('widget as a resolver → picks the charge pool picker from parentData', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: (data: Record<string, unknown>) =>
				data.poolType === 'charge' ? 'chargePoolPicker' : 'dicePoolPicker',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'combat-dice',
			parentData: { poolType: 'charge' },
			name: 'poolIdentifier',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-pool-picker--charge')).toBeTruthy();
		expect(container.querySelector('.nimble-pool-picker--dice')).toBeFalsy();
	});

	it('widget as a resolver → picks the dice pool picker from parentData', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: (data: Record<string, unknown>) =>
				data.poolType === 'charge' ? 'chargePoolPicker' : 'dicePoolPicker',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'fury',
			parentData: { poolType: 'dice' },
			name: 'poolIdentifier',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-pool-picker--dice')).toBeTruthy();
		expect(container.querySelector('.nimble-pool-picker--charge')).toBeFalsy();
	});

	it.each([
		['dicePoolPicker', 'nimble-pool-picker--dice'],
		['chargePoolPicker', 'nimble-pool-picker--charge'],
	])('widget=%s with no parent actor → editable free-text input', (widget, marker) => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget,
		} as never);
		// No `document` prop, so the picker can't resolve an actor — the
		// compendium/world-item authoring path.
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'combat-dice',
			parentData: {},
			name: 'poolIdentifier',
			onChange: noop,
		});

		const input = container.querySelector<HTMLInputElement>(`input[type="text"].${marker}`);
		expect(input).toBeTruthy();
		expect(input?.disabled).toBe(false);
		expect(input?.value).toBe('combat-dice');

		// The hint must not claim the actor has no pools — there is no actor.
		const hint = container.querySelector('.nimble-field-hint')?.textContent ?? '';
		expect(hint).toContain('not on an actor');
		expect(hint).not.toContain('defined on this actor');
	});

	it('widget resolver returning hidden → renders nothing', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: (data: Record<string, unknown>) => (data.mode === 'auto' ? 'hidden' : 'formula'),
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: '1',
			parentData: { mode: 'auto' },
			name: 'count',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-formula-input')).toBeFalsy();
		expect(container.textContent?.trim()).toBe('');
	});

	it('PredicateField → mounts <PredicateBuilder>', () => {
		const field = new PredicateField();
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: {},
			parentData: {},
			name: 'predicate',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-predicate-builder')).toBeTruthy();
	});

	it('HTMLField → mounts <RichTextEditor>', () => {
		const field = new fields.HTMLField({ required: true, nullable: false, initial: '' });
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: '<p>hi</p>',
			parentData: {},
			name: 'description',
			onChange: noop,
		});
		expect(container.querySelector('.nimble-rich-text-editor')).toBeTruthy();
	});

	it('BooleanField → mounts a checkbox', () => {
		const field = new fields.BooleanField({ required: true, nullable: false, initial: false });
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: true,
			parentData: {},
			name: 'flag',
			onChange: noop,
		});
		expect(container.querySelector('input[type="checkbox"]')).toBeTruthy();
	});

	it('ArrayField of SchemaField → each row shows the label and hint of its fields', () => {
		const field = new fields.ArrayField(
			new fields.SchemaField({
				trigger: new fields.StringField({
					required: true,
					nullable: false,
					initial: 'safeRest',
					label: 'NIMBLE.rules.chargePool.recoveries.trigger.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.trigger.hint',
				}),
				temporary: new fields.BooleanField({
					required: false,
					nullable: false,
					initial: false,
					label: 'NIMBLE.rules.chargePool.recoveries.temporary.label',
					hint: 'NIMBLE.rules.chargePool.recoveries.temporary.hint',
				}),
				refillAmount: new fields.StringField({ required: false, nullable: false, initial: '' }),
			}),
		);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: [{ trigger: 'safeRest', temporary: true, refillAmount: '' }],
			parentData: {},
			name: 'recoveries',
			onChange: noop,
		});
		const texts = (selector: string) =>
			[...container.querySelectorAll(selector)].map((el) => el.textContent?.trim());

		expect(texts('.nimble-field-row__label')).toEqual([
			'Trigger',
			'Temporary uses',
			'Refill Amount',
		]);
		expect(texts('.nimble-field-row__hint')).toEqual([
			'Event that drives this recovery (rest type, encounter event, hit, etc.).',
			'Only on a charge pool, with the Add mode. These uses are spent first. They go away when the encounter ends.',
		]);
	});

	it('widget=inlineFields → the fields of a SchemaField in one row, each named for a screen reader', async () => {
		const tier = (label: string) =>
			new fields.NumberField({ required: true, nullable: false, initial: 0, label } as never);
		const field = new fields.SchemaField(
			{ lowest: tier('Lowest tier'), highest: tier('Highest tier') },
			{
				required: true,
				nullable: false,
				widget: 'inlineFields',
			} as never,
		);
		const onChange = vi.fn();
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: { lowest: 0, highest: 0 },
			parentData: {},
			name: 'spellTiers',
			onChange,
		});
		const inputs = [...container.querySelectorAll('.nimble-inline-fields input[type="number"]')];

		expect(inputs.map((input) => input.getAttribute('aria-label'))).toEqual([
			'Lowest tier',
			'Highest tier',
		]);
		expect(container.querySelector('.nimble-field-row__label')).toBeNull();

		await fireEvent.change(inputs[1], { target: { value: '4' } });
		expect(onChange).toHaveBeenCalledWith({ lowest: 0, highest: 4 });
	});

	it('NumberField → mounts a number input', () => {
		const field = new fields.NumberField({ required: true, nullable: false, initial: 1 });
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 5,
			parentData: {},
			name: 'count',
			onChange: noop,
		});
		expect(container.querySelector('input[type="number"]')).toBeTruthy();
	});

	it('NumberField → keeps the old number when the field refuses the new one', async () => {
		const field = Object.assign(
			new fields.NumberField({ required: true, nullable: false, initial: 1, integer: true }),
			{ validate: (value: unknown) => (value === 0 ? new Error('cannot be 0') : undefined) },
		);
		const onChange = vi.fn();
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 2,
			parentData: { amount: 2 },
			name: 'amount',
			onChange,
		});
		const input = container.querySelector('input[type="number"]') as HTMLInputElement;

		await fireEvent.change(input, { target: { value: '0' } });
		expect(onChange).not.toHaveBeenCalled();
		expect(input.value).toBe('2');

		await fireEvent.change(input, { target: { value: '-1' } });
		expect(onChange).toHaveBeenCalledWith(-1);
	});

	it('StringField with choices → mounts a <select>', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: 'a',
			choices: ['a', 'b', 'c'],
		});
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'b',
			parentData: {},
			name: 'pick',
			onChange: noop,
		});
		expect(container.querySelector('select')).toBeTruthy();
	});

	it('StringField choice labels are localized', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: 'fixed',
			choices: {
				fixed: 'NIMBLE.rules.chargeConsumer.costMode.choices.fixed',
				variable: 'NIMBLE.rules.chargeConsumer.costMode.choices.variable',
			},
		});
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'fixed',
			parentData: {},
			name: 'costMode',
			onChange: noop,
		});
		const labels = [...container.querySelectorAll('option')].map((option) => option.textContent);

		expect(labels).toEqual(['Fixed', 'Variable']);
	});

	it('StringField without choices → mounts a text input', () => {
		const field = new fields.StringField({ required: true, nullable: false, initial: '' });
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'free text',
			parentData: {},
			name: 'label',
			onChange: noop,
		});
		expect(container.querySelector('input[type="text"]')).toBeTruthy();
	});

	it('widget=hidden → renders nothing', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: 'hidden',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'secret',
			parentData: {},
			name: 'id',
			onChange: noop,
		});
		expect(container.querySelector('input')).toBeFalsy();
		expect(container.querySelector('.nimble-renderer-error')).toBeFalsy();
	});

	it('showWhen returning false → renders nothing', () => {
		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			showWhen: (data: Record<string, unknown>) => data.mode === 'on',
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'hi',
			parentData: { mode: 'off' },
			name: 'value',
			onChange: noop,
		});
		expect(container.querySelector('input')).toBeFalsy();
	});

	it('unknown widget hint → falls back to type default and warns', () => {
		const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

		const field = new fields.StringField({
			required: true,
			nullable: false,
			initial: '',
			widget: 'fromula', // typo — should not match any arm
		} as never);
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: 'hi',
			parentData: {},
			name: 'value',
			onChange: noop,
		});

		// Falls through to StringField default → text input
		expect(container.querySelector('input[type="text"]')).toBeTruthy();
		expect(container.querySelector('.nimble-formula-input')).toBeFalsy();

		const messages = warnSpy.mock.calls.map((c) => c[0] as string);
		expect(messages.some((m) => m.includes('fromula') && m.includes('value'))).toBe(true);

		warnSpy.mockRestore();
	});

	it('unsupported field type → renders the inline error block and warns', () => {
		const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

		// ObjectField has no widget arm and isn't a SchemaField/PredicateField.
		const field = new fields.ObjectField({ required: true, nullable: false });
		const { container } = render(SchemaFieldRenderer, {
			field,
			value: {},
			parentData: {},
			name: 'mystery',
			onChange: noop,
		});

		expect(container.querySelector('.nimble-renderer-error')).toBeTruthy();
		expect(warnSpy).toHaveBeenCalled();

		warnSpy.mockRestore();
	});
});
