import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import localize from '#utils/localize.js';
import RulesBuilderWindow from '#view/sheets/pages/__tests__/RulesBuilderWindow.testHarness.svelte';

vi.stubGlobal('fromUuidSync', () => null);

type Rule = Record<string, unknown> & { id: string };

function itemWith(saved: Rule[] = []) {
	const system = $state({ rules: saved });
	const updateRule = vi.fn(async (id: string, data: Record<string, unknown>) => {
		system.rules = system.rules.map((rule) => (rule.id === id ? (data as Rule) : rule));
	});
	const item = {
		uuid: 'Item.surge',
		name: 'Surge',
		documentName: 'Item',
		system,
		actor: null,
		get reactive() {
			return item;
		},
		rules: {
			addRule: vi.fn(async (data: Record<string, unknown>) => {
				const rule = { label: '', identifier: '', ...data, id: 'new-pool' } as Rule;
				system.rules = [...system.rules, rule];
				return rule;
			}),
			updateRule,
			deleteRule: vi.fn(),
			failureFor: () => undefined,
		},
	};
	return item;
}

function labelInput(container: HTMLElement) {
	return container.querySelector('.nimble-rule-card__label') as HTMLInputElement;
}

function lastUpdate(item: ReturnType<typeof itemWith>) {
	return item.rules.updateRule.mock.calls.at(-1)?.[1] as Record<string, unknown>;
}

describe('the identifier of a pool in the Rules Builder', () => {
	it('a pool added here takes its identifier from its first label', async () => {
		const item = itemWith();
		const { container, getByText } = render(RulesBuilderWindow, { props: { document: item } });

		await fireEvent.click(getByText(localize('NIMBLE.rulesBuilder.addRule')));
		const chargePool = localize(CONFIG.NIMBLE.ruleTypes.chargePool);
		await fireEvent.click(getByText(chargePool, { selector: '.nimble-rule-type-picker__card *' }));
		await waitFor(() => expect(labelInput(container)).not.toBeNull());

		await fireEvent.change(labelInput(container), { target: { value: 'Surge Pool' } });

		expect(lastUpdate(item)).toMatchObject({ label: 'Surge Pool', identifier: 'surge-pool' });
	});

	it('a saved pool with no label and no identifier keeps its key when it gets a label', async () => {
		const item = itemWith([{ id: 'saved-pool', type: 'chargePool', label: '', identifier: '' }]);
		const { container } = render(RulesBuilderWindow, { props: { document: item } });

		await fireEvent.change(labelInput(container), { target: { value: 'Surge Pool' } });

		expect(lastUpdate(item)).toMatchObject({ label: 'Surge Pool', identifier: '' });
	});
});
