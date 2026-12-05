import { fireEvent, render } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RuleCard from '../RuleCard.svelte';

vi.stubGlobal('fromUuidSync', () => null);

const proseMirrorMock = foundry.applications.elements.HTMLProseMirrorElement
	.create as unknown as ReturnType<typeof vi.fn>;
proseMirrorMock.mockImplementation(() => document.createElement('div'));

const updateRule = vi.fn().mockResolvedValue(undefined);
const manager = { updateRule };

function poolRule(type: string, overrides: Record<string, unknown> = {}) {
	return { id: `test-${type}`, type, label: '', identifier: '', ...overrides };
}

function labelInput(container: HTMLElement) {
	return container.querySelector('.nimble-rule-card__label') as HTMLInputElement;
}

function identifierInput(container: HTMLElement) {
	return container.querySelector<HTMLInputElement>('[data-field="identifier"] input');
}

function lastUpdate() {
	return updateRule.mock.calls.at(-1)?.[1] as Record<string, unknown>;
}

describe('the identifier of a pool rule', () => {
	beforeEach(() => updateRule.mockClear());

	it.each(['chargePool', 'dicePool'])(
		'%s: a label fills the identifier of a new pool',
		async (type) => {
			const { container } = render(RuleCard, { rule: poolRule(type), manager, isNew: true });

			await fireEvent.change(labelInput(container), { target: { value: 'Surge Pool' } });

			expect(lastUpdate()).toMatchObject({ label: 'Surge Pool', identifier: 'surge-pool' });
		},
	);

	it('a label does not change an identifier that is already set', async () => {
		const { container } = render(RuleCard, {
			rule: poolRule('chargePool', { label: 'Surge Pool', identifier: 'surge' }),
			manager,
		});

		await fireEvent.change(labelInput(container), { target: { value: 'Storm Pool' } });

		expect(lastUpdate()).toMatchObject({ label: 'Storm Pool', identifier: 'surge' });
	});

	it('a rename keeps the key of an older pool that has no identifier', async () => {
		const { container } = render(RuleCard, {
			rule: poolRule('chargePool', { label: 'Surge Pool' }),
			manager,
		});

		await fireEvent.change(labelInput(container), { target: { value: 'Storm Pool' } });

		expect(lastUpdate()).toMatchObject({ label: 'Storm Pool', identifier: '' });
	});

	it.each(['chargePool', 'dicePool'])('%s: Advanced shows the identifier to edit', async (type) => {
		const { container } = render(RuleCard, {
			rule: poolRule(type, { identifier: 'surge-pool' }),
			manager,
		});
		const input = identifierInput(container);
		expect(input?.value).toBe('surge-pool');
		expect(input?.getAttribute('aria-label')).toBeTruthy();

		await fireEvent.change(input as HTMLInputElement, { target: { value: 'surge' } });

		expect(lastUpdate()).toMatchObject({ identifier: 'surge' });
	});

	it('a rule that is not a pool keeps its identifier out of the card', async () => {
		const { container } = render(RuleCard, {
			rule: { id: 'test-note', type: 'note', label: '', identifier: '' },
			manager,
			isNew: true,
		});
		expect(identifierInput(container)).toBeNull();

		await fireEvent.change(labelInput(container), { target: { value: 'Surge Pool' } });

		expect(lastUpdate()).toMatchObject({ label: 'Surge Pool', identifier: '' });
	});
});
