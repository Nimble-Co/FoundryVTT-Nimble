import { fireEvent, render, screen } from '@testing-library/svelte';
import DamageOutcomeNode from '../DamageOutcomeNode.svelte';
import DamageNodeTestHarness from './DamageNode.testHarness.svelte';

/** A Damage Outcome step that the creature that uses this takes: its button on the card. */

const userOutcome = {
	id: 'super-miss',
	type: 'damageOutcome',
	outcome: 'fullDamage',
	recipient: 'self',
	damageType: 'lightning',
	parentNode: 'super',
	parentContext: 'miss',
	roll: { class: 'Roll', formula: '9', total: 9, options: {}, terms: [] },
};

function card(
	state: { amount: number | null; taken: number | null } | null,
	{ keepWaits = false } = {},
) {
	return {
		id: 'card',
		speaker: { actor: 'hero' },
		system: { isMiss: true, actorType: 'character', permissions: {} },
		cardRerolls: { pendingKeep: () => (keepWaits ? {} : null) },
		userDamage: vi.fn(() => state),
		applyUserDamage: vi.fn(),
	};
}

type GameStub = { settings: unknown; user: { isGM?: boolean; id?: string } };
const gameStub = () => game as unknown as GameStub;
const rollStub = () => (globalThis as unknown as { Roll: { fromData: unknown } }).Roll;
let saved: { settings: unknown; user: unknown; fromData: unknown; damageTypes: unknown };

function show(message: ReturnType<typeof card>, { isGM = true, ownsUser = false } = {}) {
	gameStub().user = { isGM, id: isGM ? 'gm' : 'player' };
	vi.stubGlobal('ChatMessage', { getSpeakerActor: () => ({ name: 'Hero', isOwner: ownsUser }) });
	return render(DamageNodeTestHarness, {
		props: { messageDocument: message, node: userOutcome, component: DamageOutcomeNode },
	});
}

const takeButton = () => screen.queryByRole('button', { name: /Take the Damage|Damage Taken/ });

beforeEach(() => {
	saved = {
		settings: gameStub().settings,
		user: gameStub().user,
		fromData: rollStub().fromData,
		damageTypes: CONFIG.NIMBLE.damageTypes,
	};
	gameStub().settings = { get: () => false };
	rollStub().fromData = (data: Record<string, unknown>) => ({ ...data, dice: [] });
	CONFIG.NIMBLE.damageTypes = { lightning: 'Lightning' } as never;
});

afterEach(() => {
	gameStub().settings = saved.settings;
	gameStub().user = saved.user as GameStub['user'];
	rollStub().fromData = saved.fromData;
	CONFIG.NIMBLE.damageTypes = saved.damageTypes as never;
	vi.unstubAllGlobals();
});

describe('the damage that the user takes', () => {
	it('has a button that deals it to the user', async () => {
		const message = card({ amount: 5, taken: null });
		show(message);

		const button = takeButton() as HTMLButtonElement;
		expect(button.textContent?.trim()).toBe('Take the Damage');
		expect(button.disabled).toBe(false);
		await fireEvent.click(button);
		expect(message.applyUserDamage).toHaveBeenCalledWith('super-miss');
	});

	it('says what it dealt once it is taken, and cannot be used again', () => {
		show(card({ amount: 5, taken: 5 }));

		const button = takeButton() as HTMLButtonElement;
		expect(button.textContent?.trim()).toBe('Damage Taken: 5');
		expect(button.disabled).toBe(true);
	});

	it('waits while a roll of the card still has a result to keep', () => {
		show(card({ amount: 5, taken: null }, { keepWaits: true }));

		const button = takeButton() as HTMLButtonElement;
		expect(button.disabled).toBe(true);
		expect(button.dataset.tooltip).toBe('Keep a result first');
	});

	it('cannot be used when the user has no token on the scene', () => {
		show(card({ amount: null, taken: null }));

		const button = takeButton() as HTMLButtonElement;
		expect(button.disabled).toBe(true);
		expect(button.dataset.tooltip).toBe('The creature that used this has no token on the scene.');
	});

	it("is the user's owner's to click; another player only reads who takes it", () => {
		show(card({ amount: 5, taken: null }), { isGM: false, ownsUser: true });
		expect(takeButton()).not.toBeNull();
	});

	it('shows another player who takes it, with no button', () => {
		show(card({ amount: 5, taken: null }), { isGM: false, ownsUser: false });

		expect(takeButton()).toBeNull();
		expect(screen.getByText('Hero takes this damage.')).toBeTruthy();
	});

	it('shows nothing more when the card does not show this outcome', () => {
		show(card(null));

		expect(takeButton()).toBeNull();
		expect(screen.queryByText('Hero takes this damage.')).toBeNull();
	});
});
