import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { createSubscriber } from 'svelte/reactivity';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FieldRestDialog from '../FieldRestDialog.svelte';

interface Bonus {
	id: string;
	label: string;
	source: string | null;
	amount: number;
}

const song: Bonus = {
	id: 'Actor.Brann.ActiveEffect.song.bonus',
	label: 'Song of Rest',
	source: 'Lia',
	amount: 3,
};

/** A Berserker 3 hero. Its data is plain, and `reactive` tells the window of a change, as on the real actor. */
function hero(bonuses: Bonus[] = []) {
	let notify = () => {};
	const subscribe = createSubscriber((update) => {
		notify = update;
		return () => {
			notify = () => {};
		};
	});
	const actor = {
		uuid: 'Actor.Brann',
		items: [{ type: 'class', system: { hitDieSize: 12, classLevel: 3 } }],
		system: {
			attributes: { hitDice: { 12: { current: 3 } }, fieldRestBonuses: bonuses },
			skills: {},
		},
		get reactive() {
			subscribe();
			return actor;
		},
		/** An effect with a Field Rest Bonus came or went: the actor prepared its data again. */
		async setBonuses(next: Bonus[]) {
			actor.system = {
				...actor.system,
				attributes: { ...actor.system.attributes, fieldRestBonuses: next },
			};
			notify();
			await tick();
		},
	};
	return actor;
}

function openWindow(actor: ReturnType<typeof hero>) {
	const dialog = { submit: vi.fn(), setPosition: vi.fn() };
	render(FieldRestDialog, { props: { document: actor, dialog, optionSwapOffer: null } as never });
	return dialog;
}

const songLine = () => screen.queryByRole('checkbox', { name: /Song of Rest: \+3 HP/ });

async function restWithOneDie(dialog: { submit: ReturnType<typeof vi.fn> }) {
	await fireEvent.click(screen.getByRole('button', { name: 'Increase d12' }));
	await fireEvent.click(screen.getByRole('button', { name: /Rest & Spend 1 Hit Die/ }));
	return dialog.submit.mock.calls[0][0] as { bonusIds: string[] };
}

afterEach(() => cleanup());

describe('Field Rest window bonus lines', () => {
	it('shows a bonus that arrives while the window is open, ticked, and the rest gets it', async () => {
		const actor = hero();
		const dialog = openWindow(actor);
		expect(songLine()).toBeNull();

		await actor.setBonuses([song]);

		expect((songLine() as HTMLInputElement | null)?.checked).toBe(true);
		expect((await restWithOneDie(dialog)).bonusIds).toEqual([song.id]);
	});

	it('takes away the line of a bonus that goes while the window is open', async () => {
		const actor = hero([song]);
		const dialog = openWindow(actor);
		expect(songLine()).not.toBeNull();

		await actor.setBonuses([]);

		expect(songLine()).toBeNull();
		expect((await restWithOneDie(dialog)).bonusIds).toEqual([]);
	});

	it('sends no unticked bonus', async () => {
		const dialog = openWindow(hero([song]));

		await fireEvent.click(screen.getByRole('button', { name: 'Increase d12' }));
		await fireEvent.click(songLine() as HTMLElement);
		await fireEvent.click(screen.getByRole('button', { name: /Rest & Spend 1 Hit Die/ }));

		expect(dialog.submit.mock.calls[0][0].bonusIds).toEqual([]);
	});
});
