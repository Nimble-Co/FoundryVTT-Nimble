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
});

/** Show and Hide are kept per use on this client, so each test has a use of its own. */
function renderHost(useId: string, applied: boolean) {
	game.user = { ...(savedUser as object), isGM: true };
	const events = [{ ...line, useId }];
	fixture = inlineUseFixture(damageUse(applied), {
		useId,
		host: { type: 'feature', system: {}, flags: { [SYSTEM_ID]: { events } } },
	});
	const host = Object.assign(fixture.host, { reactive: fixture.host });
	return render(CardEvents, { props: { messageDocument: host } });
}

describe('a line that heads an Inline Use', () => {
	it('shows the steps under the line while a step waits for a click, and Hide hides them', async () => {
		renderHost('waiting', false);

		expect(screen.getByRole('group', { name: 'The steps of Primordial Force' })).toBeTruthy();
		const hide = screen.getByRole('button', { name: 'Hide the steps of Primordial Force' });
		expect(hide.getAttribute('aria-expanded')).toBe('true');

		await fireEvent.click(hide);
		await tick();

		expect(screen.queryByRole('group', { name: 'The steps of Primordial Force' })).toBeNull();
	});

	it('folds once nothing waits, says what the use did, and Show shows the steps again', async () => {
		const view = renderHost('done', true);
		openDoneLines(view.container);

		expect(screen.queryByRole('group')).toBeNull();
		expect(screen.getByText('Applied: 3 damage to Goblin')).toBeTruthy();

		await fireEvent.click(
			screen.getByRole('button', { name: 'Show the steps of Primordial Force' }),
		);
		await tick();

		expect(screen.getByRole('group', { name: 'The steps of Primordial Force' })).toBeTruthy();
	});
});
