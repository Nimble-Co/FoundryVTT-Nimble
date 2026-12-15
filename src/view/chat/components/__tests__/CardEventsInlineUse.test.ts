import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { CardEvent } from '#types/cardEvent.d.ts';
import {
	type InlineUseFixture,
	inlineUseFixture,
} from '../../../../../tests/fixtures/inlineUse.js';
import { openDoneLines } from '../../../../../tests/fixtures/openDoneLines.js';
// @ts-expect-error - Svelte component default export is provided by the Svelte compiler
import CardEvents from '../CardEvents.svelte';

vi.mock('../InlineUseBody.svelte', async () => import('./InlineUseBody.testHarness.svelte'));

const line: CardEvent = {
	id: 'freeUse.1',
	kind: 'freeUse',
	icon: 'fa-solid fa-forward',
	text: { key: 'NIMBLE.chat.events.freeUse.text', data: { name: 'Mig', item: 'Primordial Force' } },
	at: 1,
};

const damageUse = (applied: boolean) => ({
	type: 'feature',
	system: {
		name: 'Primordial Force',
		targets: ['Scene.s.Token.goblin'],
		activation: {
			effects: [{ id: 'dmg', type: 'damage', parentNode: null, parentContext: null }],
		},
		...(applied
			? { appliedDamage: { targets: [{ uuid: 'T', tokenName: 'Goblin', amount: 3 }] } }
			: {}),
	},
	flags: {},
});

let fixture: InlineUseFixture;
const game = (globalThis as unknown as { game: { user: unknown } }).game;
const savedUser = game.user;

afterEach(() => {
	fixture?.restore();
	game.user = savedUser;
	vi.unstubAllGlobals();
});

/** Show and Hide are kept per use on this client, so each test has a use of its own. */
function renderHost(useId: string, applied: boolean, head: CardEvent = line) {
	game.user = { ...(savedUser as object), isGM: true };
	vi.stubGlobal('fromUuidSync', () => null);
	const events = [{ ...head, useId }];
	fixture = inlineUseFixture(damageUse(applied), {
		useId,
		host: { type: 'feature', system: {}, flags: { [SYSTEM_ID]: { events } } },
	});
	const host = Object.assign(fixture.host, { reactive: fixture.host });
	return render(CardEvents, { props: { messageDocument: host } });
}

describe('a line that heads an Inline Use', () => {
	it('is one folded button with the name, a Free tag and the steps that wait', async () => {
		renderHost('waiting', false);

		const head = screen.getByRole('button', { name: 'Show the steps of Primordial Force' });
		expect(head).toHaveAttribute('aria-expanded', 'false');
		expect(head).toHaveTextContent('Primordial Force');
		expect(head).toHaveTextContent('Free');
		expect(head).toHaveTextContent('1 for you');
		expect(screen.queryByRole('group', { name: 'The steps of Primordial Force' })).toBeNull();

		await fireEvent.click(head);
		await tick();

		expect(head).toHaveAttribute('aria-expanded', 'true');
		expect(head).toHaveAccessibleName('Hide the steps of Primordial Force');
		expect(screen.getByRole('group', { name: 'The steps of Primordial Force' })).toBeTruthy();
	});

	it('says what the use did once nothing waits, with a check in place of the count', () => {
		const view = renderHost('done', true);
		openDoneLines(view.container);

		const head = screen.getByRole('button', { name: 'Show the steps of Primordial Force' });
		expect(head).toHaveTextContent('Applied: 3 damage to Goblin');
		expect(head).not.toHaveTextContent('left');
		expect(head.querySelector('.fa-check')).not.toBeNull();
	});

	it('has a Reaction tag in place of Free on a reaction use', () => {
		const reaction: CardEvent = {
			...line,
			action: {
				kind: 'freeUse',
				holderUuid: 'Actor.mig',
				holderName: 'Mig',
				items: [],
				free: { of: [], reason: { key: 'reason' }, spendsAction: true, reaction: true },
				state: 'used',
			},
		};
		renderHost('reaction', false, reaction);

		const head = screen.getByRole('button', { name: 'Show the steps of Primordial Force' });
		expect(head).toHaveTextContent('Reaction');
		expect(head).not.toHaveTextContent('Free');
	});

	it('keeps the Free tag on a use that spends its actions but is not a reaction', () => {
		const spends: CardEvent = {
			...line,
			action: {
				kind: 'freeUse',
				holderUuid: 'Actor.mig',
				holderName: 'Mig',
				items: [],
				free: { of: [], reason: { key: 'reason' }, spendsAction: true },
				state: 'used',
			},
		};
		renderHost('spends', false, spends);

		const head = screen.getByRole('button', { name: 'Show the steps of Primordial Force' });
		expect(head).toHaveTextContent('Free');
		expect(head).not.toHaveTextContent('Reaction');
	});
});
