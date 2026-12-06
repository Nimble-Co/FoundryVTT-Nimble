import { fireEvent, render, screen } from '@testing-library/svelte';
import EffectStepRow from '../EffectStepRow.svelte';
import HealingNode from '../HealingNode.svelte';
import SavingThrowNode from '../SavingThrowNode.svelte';
import StepChips from './StepChips.testHarness.svelte';

type GameStub = { user: { isGM?: boolean; id?: string } };
const gameStub = () => (globalThis as unknown as { game: GameStub }).game;
let previousUser: GameStub['user'];

beforeEach(() => {
	previousUser = gameStub().user;
	gameStub().user = { isGM: true, id: 'gm' };
	vi.stubGlobal('canvas', { tokens: { controlled: [] } });
});

afterEach(() => {
	gameStub().user = previousUser;
	vi.stubGlobal('canvas', undefined);
});

const row = (fields: Record<string, unknown> = {}) => ({
	img: 'icons/dazed.webp',
	name: 'Dazed',
	appliedLines: [],
	notes: [],
	button: { label: 'Apply to Targets', disabled: false, tooltip: null },
	busy: false,
	onApply: vi.fn(),
	...fields,
});

describe('a step as a chip', () => {
	it('shows the short word, and keeps the full words for the tooltip and the screen reader', async () => {
		const props = row();
		render(StepChips, { props: { component: EffectStepRow, ...props } });

		const chip = screen.getByRole('button', { name: 'Apply to Targets: Dazed' });
		expect(chip).toHaveTextContent(/^Dazed$/);
		expect(chip).toHaveAttribute('data-tooltip', 'Apply to Targets: Dazed');

		await fireEvent.click(chip);
		expect(props.onApply).toHaveBeenCalledOnce();
	});

	it('is done after the click: a check and a dashed border, and a click does nothing', async () => {
		const props = row({ appliedLines: ['Goblin'], button: null });
		const { container } = render(StepChips, { props: { component: EffectStepRow, ...props } });

		const chip = screen.getByRole('button', { name: 'Dazed: Goblin' });
		expect(chip).toHaveAttribute('aria-disabled', 'true');
		expect(chip.querySelector('.fa-check')).not.toBeNull();
		expect(container.querySelector('.nimble-step-chip--done')).not.toBeNull();

		await fireEvent.click(chip);
		expect(props.onApply).not.toHaveBeenCalled();
	});

	it('cannot be clicked with no target, and says why', () => {
		const props = row({
			button: { label: 'Apply to Targets', disabled: true, tooltip: 'No targets' },
		});
		render(StepChips, { props: { component: EffectStepRow, ...props } });

		const chip = screen.getByRole('button', { name: 'Apply to Targets: Dazed. No targets' });
		expect(chip).toHaveAttribute('aria-disabled', 'true');
	});
});

describe('a healing step as a chip', () => {
	const node = {
		id: 'heal',
		healingType: 'tempHealing',
		recipient: 'self',
		roll: { class: 'Roll', formula: '1d4', total: 3, terms: [] },
	};

	function card(applied: boolean) {
		const message = {
			author: { id: 'gm' },
			system: {
				actorType: 'npc',
				permissions: 0,
				targets: [],
				appliedHealing: applied
					? {
							heal: {
								healingType: 'tempHealing',
								amount: 3,
								targets: [{ tokenName: 'Mig', previousTempHp: 0, newTempHp: 3 }],
							},
						}
					: {},
				activation: { effects: [] },
			},
			reactive: null as unknown,
			applyHealing: vi.fn(),
			undoHealing: vi.fn(),
		};
		message.reactive = message;
		return message;
	}

	it('shows the value and the word, and the click applies it', async () => {
		const message = card(false);
		render(StepChips, { props: { component: HealingNode, messageDocument: message, node } });

		const chip = screen.getByRole('button', { name: 'Apply Healing: 3 Temp HP' });
		expect(chip).toHaveTextContent('3 Temp HP');
		await fireEvent.click(chip);
		expect(message.applyHealing).toHaveBeenCalledWith(3, 'tempHealing', 'heal', 'self');
	});

	it('keeps its undo on the done chip', async () => {
		const message = card(true);
		render(StepChips, { props: { component: HealingNode, messageDocument: message, node } });

		expect(screen.getByRole('button', { name: 'Healing Applied: 3 Temp HP: Mig' })).toHaveAttribute(
			'aria-disabled',
			'true',
		);
		await fireEvent.click(screen.getByRole('button', { name: 'Undo Healing' }));
		expect(message.undoHealing).toHaveBeenCalledWith('heal');
	});
});

describe('a save step as a chip', () => {
	const node = {
		id: 'save',
		type: 'savingThrow',
		savingThrowType: 'will',
		saveDC: 12,
		parentNode: null,
		parentContext: null,
		on: {},
	};
	const g = globalThis as unknown as { game: { messages?: unknown } };
	let messages: unknown;

	beforeEach(() => {
		messages = g.game.messages;
		vi.stubGlobal('Roll', {
			replaceFormulaData: (formula: string) => formula,
			safeEval: (formula: string) => Number(formula),
		});
		vi.stubGlobal(
			'fromUuidSync',
			vi.fn(() => null),
		);
	});

	afterEach(() => {
		g.game.messages = messages;
		vi.unstubAllGlobals();
	});

	const saveCard = (id: string, actorName: string, result: string | null) => ({
		id,
		type: 'savingThrow',
		flags: { nimble: { askedBy: { cardId: 'use1', nodeId: 'save' } } },
		system: { actorName, actorUuid: null, reportedSaveResult: result },
	});

	it('rolls the save, and names each saver with the result of their save card', async () => {
		g.game.messages = {
			contents: [
				saveCard('s1', 'Goblin', 'failed'),
				saveCard('s2', 'Ogre', 'succeeded'),
				saveCard('s3', 'Wolf', null),
				{
					...saveCard('s4', 'Bat', 'failed'),
					flags: { nimble: { askedBy: { cardId: 'other', nodeId: 'save' } } },
				},
			],
		};
		const card = {
			id: 'use1',
			flags: {},
			system: { activation: { effects: [node] } },
			speaker: null,
		};
		render(StepChips, { props: { component: SavingThrowNode, messageDocument: card, node } });

		expect(screen.getByRole('button', { name: /^Roll Save: .*DC 12$/ })).toBeTruthy();
		const results = [...document.querySelectorAll('.nimble-save-chips__result')].map((el) => [
			el.textContent?.replace(/\s+/g, ' ').trim(),
			el.classList.contains('nimble-save-chips__result--failed'),
		]);
		expect(results).toEqual([
			['Goblin Failed', true],
			['Ogre Saved', false],
			['Wolf', false],
		]);
	});
});
