import { render, screen } from '@testing-library/svelte';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { NimbleCharacter } from '../../../../documents/actor/character.js';
import WeaponCard from '../WeaponCard.svelte';

function createActor(pool: { identifier: string; current: number; max: number } | null) {
	const items = [
		{
			id: 'item-1',
			name: 'Rally',
			rules: new Map(
				pool
					? [
							[
								'0',
								{
									type: 'chargePool',
									identifier: pool.identifier,
									max: String(pool.max),
									initial: 'max',
								},
							],
						]
					: [],
			),
			flags: {
				nimble: {
					chargePools: pool ? { [pool.identifier]: { current: pool.current, max: pool.max } } : {},
				},
			},
		},
	];

	const actor = {
		id: 'attack-panel-actor',
		type: 'character',
		flags: { nimble: { chargePools: {} } },
		items: Object.assign(items, {
			contents: items,
			get: (id: string) => items.find((item) => item.id === id),
		}),
		getRollData: () => ({}),
	} as Record<string, unknown>;

	actor.reactive = actor;

	return actor as unknown as NimbleCharacter;
}

describe('WeaponCard', () => {
	beforeAll(() => {
		// The badge tooltip escapes every interpolated value; the shared Foundry
		// mock has no escapeHTML, so stand one in for this suite only.
		(foundry.utils as unknown as { escapeHTML: (value: string) => string }).escapeHTML = (
			value: string,
		) => value;
	});

	it('shows the remaining charges for an item with a pool', () => {
		render(WeaponCard, {
			name: 'Rally',
			actor: createActor({ identifier: 'rally-uses', current: 1, max: 3 }),
			itemId: 'item-1',
			onclick: vi.fn(),
		});

		expect(screen.getByText('1/3')).toBeInTheDocument();
	});

	it('renders no charge badge for an item without pools', () => {
		const { container } = render(WeaponCard, {
			name: 'Longsword',
			actor: createActor(null),
			itemId: 'item-1',
			onclick: vi.fn(),
		});

		expect(container.querySelector('.charge-indicator')).not.toBeInTheDocument();
	});

	it('renders no charge badge for a card with no item behind it', () => {
		const { container } = render(WeaponCard, {
			name: 'Unarmed Strike',
			onclick: vi.fn(),
		});

		expect(container.querySelector('.charge-indicator')).not.toBeInTheDocument();
	});

	it('keeps the card clickable when its pool is empty', async () => {
		const onclick = vi.fn();
		render(WeaponCard, {
			name: 'Rally',
			actor: createActor({ identifier: 'rally-uses', current: 0, max: 3 }),
			itemId: 'item-1',
			onclick,
		});

		expect(screen.getByText('0/3')).toBeInTheDocument();

		const row = screen.getByRole('button', { name: /rally/i });
		expect(row).not.toHaveAttribute('disabled');
		row.click();

		expect(onclick).toHaveBeenCalledTimes(1);
	});

	it('tags the card Active while the actor has an effect that the item gave, and keeps it usable', () => {
		const onclick = vi.fn();
		render(WeaponCard, { name: 'Rage', active: true, onclick });

		expect(screen.getByText('Active')).toBeInTheDocument();
		screen.getByRole('button', { name: /rage/i }).click();
		expect(onclick).toHaveBeenCalledTimes(1);
	});

	it('has no Active tag otherwise', () => {
		render(WeaponCard, { name: 'Rage', onclick: vi.fn() });

		expect(screen.queryByText('Active')).toBeNull();
	});

	it('shows a short warning for an unmet requirement and keeps the detail on the tooltip', () => {
		const { container } = render(WeaponCard, {
			name: 'Greatsword',
			properties: ['2-Handed'],
			damage: '3d4',
			notice: 'Requires Strength 2. You have 0. Weapons used without proficiency cannot crit.',
			noticeLabel: 'Not enough Strength',
			onclick: vi.fn(),
		});

		expect(screen.getByText('Not enough Strength')).toBeInTheDocument();
		expect(
			screen.queryByText(
				'Requires Strength 2. You have 0. Weapons used without proficiency cannot crit.',
			),
		).toBeNull();
		expect(container.querySelector('.weapon-card__notice')).toHaveAttribute(
			'data-tooltip',
			'Requires Strength 2. You have 0. Weapons used without proficiency cannot crit.',
		);
	});

	describe('expanded description', () => {
		const enrichHTML = foundry.applications.ux.TextEditor.implementation
			.enrichHTML as unknown as ReturnType<typeof vi.fn>;

		afterEach(() => {
			enrichHTML.mockImplementation((html: string) => Promise.resolve(html));
		});

		it('resolves an @ formula against the roll data of the actor', async () => {
			enrichHTML.mockImplementation(
				(raw: string, options?: { rollData?: Record<string, unknown> }) =>
					Promise.resolve(
						raw.replace(/\[\[@(\w+)\]\]/g, (_, key: string) =>
							String(options?.rollData?.[key] ?? 0),
						),
					),
			);
			const actor = {
				getRollData: () => ({ key: 3 }),
				items: { get: (id: string) => (id === 'rage' ? rage : undefined) },
			};
			const rage = { isEmbedded: true, actor, getRollData: () => ({ description: '' }) };

			render(WeaponCard, {
				name: 'Rage',
				actor: actor as unknown as NimbleCharacter,
				itemId: 'rage',
				description: 'A maximum of [[@key]] Fury Dice.',
				isExpanded: true,
				onclick: vi.fn(),
			});

			expect(await screen.findByText('A maximum of 3 Fury Dice.')).toBeInTheDocument();
		});
	});
});
