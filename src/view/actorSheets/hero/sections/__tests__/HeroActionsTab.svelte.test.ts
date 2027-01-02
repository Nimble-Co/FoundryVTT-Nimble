import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import {
	blankHero,
	dicePoolContext,
	dicePoolHero,
	heroContext,
	heroTurn,
	itemState,
	manaCaster,
	monsterAbility,
	weaponItem,
} from '../../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { ALL_ACTIONS, createSheetUiState, revealIn } from '../../../shared/sheetUiState.ts';
import { heroActionsTab } from '../../heroActionsTab.ts';
import { heroCompanionsTab } from '../../heroCompanionsTab.ts';
import type { HeroActorLike, HeroSheetContext } from '../../heroSource.ts';
import HeroActionsTab from '../HeroActionsTab.svelte';
import HeroCompanionsTab from '../HeroCompanionsTab.svelte';

const ACTIONS = 'NIMBLE.actorSheet.hero.actions';
const REACTIONS = 'NIMBLE.ui.heroicActions.reactions';

function renderTab(
	actor: HeroActorLike = dicePoolHero(),
	context: HeroSheetContext = dicePoolContext(),
	options: { editing?: boolean; columns?: 1 | 2 } = {},
) {
	const ui = $state({ ...createSheetUiState('actions'), editing: options.editing ?? false });
	const perform = vi.fn();
	const view = heroActionsTab(actor, context);
	const { rerender } = render(HeroActionsTab, { view, ui, perform, columns: options.columns ?? 2 });
	return { ui, perform, show: (next: typeof view) => rerender({ view: next }) };
}

const rowOf = (id: string) => {
	const row = document.querySelector<HTMLElement>(`[data-row-id="${id}"]`);
	if (!row) throw new Error(`no row ${id}`);
	return row;
};

const chooseLabel = (name: RegExp) => new RegExp(`${ACTIONS}.chooseUse.*${name.source}`);

describe('HeroActionsTab', () => {
	it.each([
		['Actions', heroTurn(), null, 'commandUsed'],
		['Companions', heroTurn(), null, 'commandUsed'],
		['Actions', heroTurn({ isTurn: false }), 'slot', 'commandTurn'],
		['Companions', heroTurn({ actions: { current: 0 } }), 'slot', 'commandCost'],
		['Actions', null, 'slot', 'commandCombat'],
	] as const)(
		'opens the command from %s and explains the restriction (case %#)',
		async (tab, combat, turnKey, reason) => {
			const actor = blankHero();
			const context = heroContext({ combat });
			const identifier = 'shadow-minion';
			const members = ['a', 'b'].map((tokenId) => ({ tokenId, castId: tokenId, itemId: 'strike' }));
			actor.activeSummons = members.map(({ castId }) => ({
				id: castId,
				summonIdentifier: identifier,
				sourceName: 'Summon Shadow',
				creatureName: 'Shadow Minion',
				creatureImg: '',
				presence: 'token',
				hasTokens: true,
				count: 1,
				sceneId: 'here',
				sceneName: 'Here',
				onThisScene: true,
			}));
			actor.minionCommands = [
				{
					identifier,
					sourceId: 'spell',
					name: 'Shadow Minion',
					img: '',
					attack: 'Strike',
					formula: '1d12',
					walk: 6,
					reach: 1,
					cost: 1,
					limit: 1,
					grouped: true,
					ownTurn: true,
					turnKey,
					members,
				},
			];
			const perform = vi.fn();
			const ui = $state(createSheetUiState('actions'));
			if (tab === 'Actions')
				render(HeroActionsTab, { view: heroActionsTab(actor, context), ui, perform, columns: 1 });
			else render(HeroCompanionsTab, { view: heroCompanionsTab(actor, context), ui, perform });
			const row = within(rowOf('command-shadow-minion-a-Strike'));
			expect(row.getByText(`NIMBLE.actorSheet.hero.companions.${reason}`)).toBeInTheDocument();
			const use = row.getByRole('button', {
				name: /^NIMBLE\.actorSheet\.hero\.companions\.commandAttack/,
			});
			expect(use).not.toHaveAttribute('aria-disabled', 'true');
			await fireEvent.click(use);
			expect(perform).toHaveBeenCalledWith({
				kind: 'commandMinions',
				identifier,
				attack: 'Strike',
				tokenId: 'a',
			});
		},
	);

	it('sends the intent of a row', async () => {
		const { perform } = renderTab();

		await fireEvent.click(screen.getByRole('button', { name: /row\.use.*Greataxe/ }));

		expect(perform).toHaveBeenCalledWith({ kind: 'activate', itemId: 'greataxe' });
	});

	it('shows the reason of a blocked row and sends nothing', async () => {
		const gate = {
			code: 'insufficientCharges' as const,
			poolLabel: 'Rage',
			poolMax: 1,
			per: 'round' as const,
		};
		const { perform } = renderTab(
			dicePoolHero(),
			dicePoolContext({
				itemState: { ...dicePoolContext().itemState, rage: itemState({ actionCost: 1, gate }) },
			}),
		);
		const use = within(rowOf('rage')).getByRole('button', { name: /Rage\. .*usedThis/ });

		expect(use).toHaveAttribute('aria-disabled', 'true');
		expect(within(rowOf('rage')).getByText(/usedThis/)).toBeInTheDocument();
		await fireEvent.click(use);
		expect(perform).not.toHaveBeenCalled();
	});

	it('opens the choice step of Defend, names the target, and sends the reaction', async () => {
		const { ui, perform } = renderTab(blankHero(), heroContext({ targets: ['Goblin'] }));
		const use = screen.getByRole('button', { name: chooseLabel(/defend/) });

		await fireEvent.click(use);
		expect(ui.choiceStep).toBe('heroic-defend');
		expect(use).toHaveAttribute('aria-expanded', 'true');
		const step = within(rowOf('heroic-defend')).getByRole('group');
		expect(within(step).getByText(/actions\.target .*Goblin/)).toBeInTheDocument();

		await fireEvent.click(
			within(step).getByRole('button', { name: `${REACTIONS}.defend.confirm` }),
		);
		expect(perform).toHaveBeenCalledWith({ kind: 'reaction', reaction: 'defend' });
		expect(ui.choiceStep).toBeNull();
	});

	it('lists the equipped melee weapons and Unarmed Strike for an Opportunity Attack', async () => {
		const { perform } = renderTab();

		await fireEvent.click(screen.getByRole('button', { name: chooseLabel(/opportunity/) }));
		const step = within(rowOf('heroic-opportunity')).getByRole('group');
		expect(within(step).queryByRole('button', { name: 'Javelin' })).toBeNull();
		expect(
			within(step).getByRole('button', { name: 'NIMBLE.ui.heroicActions.unarmedStrike' }),
		).toBeInTheDocument();

		await fireEvent.click(within(step).getByRole('button', { name: 'Greataxe' }));
		expect(perform).toHaveBeenCalledWith({ kind: 'opportunityAttack', weaponId: 'greataxe' });
	});

	it('Assess: picks an option, goes back, then picks an option and a skill', async () => {
		const { ui, perform } = renderTab(blankHero(), heroContext());

		await fireEvent.click(screen.getByRole('button', { name: chooseLabel(/assess/) }));
		const step = () => within(rowOf('heroic-assess')).getByRole('group');
		await fireEvent.click(within(step()).getByRole('button', { name: /askQuestion\.title/ }));
		await fireEvent.click(within(step()).getByRole('button', { name: `${ACTIONS}.back` }));
		const options = within(step()).getAllByRole('button');
		expect(options).toHaveLength(3);

		await fireEvent.click(options[1]);
		await fireEvent.click(within(step()).getByRole('button', { name: /NIMBLE\.skills\.might/ }));
		expect(perform).toHaveBeenCalledWith({
			kind: 'assess',
			option: 'create-opening',
			skill: 'might',
		});
		expect(ui.choiceStep).toBeNull();
	});

	it('opens the dice step from outside, spends the dice that you pick, and cancels', async () => {
		const { ui, perform } = renderTab(dicePoolHero(), dicePoolContext({ combat: heroTurn() }));
		expect(within(rowOf('bloodlust')).queryByRole('group')).toBeNull();

		revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });
		const step = await within(rowOf('bloodlust')).findByRole('group', {
			name: `${ACTIONS}.pickDice`,
		});
		const spend = within(step).getByRole('button', { name: `${ACTIONS}.spend` });
		expect(spend).toHaveAttribute('aria-disabled', 'true');

		const dice = within(step).getAllByRole('button', { pressed: false });
		await fireEvent.click(dice[1]);
		await fireEvent.click(dice[0]);
		expect(dice[0]).toHaveAttribute('aria-pressed', 'true');
		await fireEvent.click(spend);
		expect(perform).toHaveBeenCalledWith({
			kind: 'spendDice',
			itemId: 'bloodlust',
			ruleId: 'bloodlustDice',
			poolId: 'fury',
			indices: [0, 1],
		});
		expect(ui.choiceStep).toBeNull();

		revealIn(ui, { tab: 'actions', rowId: 'bloodFrenzy', step: 'choice' });
		const frenzy = await within(rowOf('bloodFrenzy')).findByRole('group', {
			name: `${ACTIONS}.pickDice`,
		});
		const faces = within(frenzy).getAllByRole('button', { pressed: false });
		expect(faces[1]).toBeDisabled();
		await fireEvent.click(within(frenzy).getByRole('button', { name: `${ACTIONS}.cancel` }));
		expect(ui.choiceStep).toBeNull();
		expect(perform).toHaveBeenCalledTimes(1);
	});

	it('shows the note of an empty pool and nothing to pick', async () => {
		const { ui } = renderTab(
			dicePoolHero(),
			dicePoolContext({
				dicePools: [{ id: 'fury', label: 'Fury Dice', dieSize: 'd6', max: 3, faces: [] }],
			}),
		);

		revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });
		const step = await within(rowOf('bloodlust')).findByRole('group', {
			name: `${ACTIONS}.pickDice`,
		});
		expect(within(step).getByText(/spendRequestEmptyPool/)).toBeInTheDocument();
		expect(within(step).queryByRole('button', { name: `${ACTIONS}.spend` })).toBeNull();
	});

	it('opens every row with Expand all, and closes them with Collapse all', async () => {
		const { ui } = renderTab();
		const ids = [...document.querySelectorAll('[data-row-id]')].map((row) =>
			row.getAttribute('data-row-id'),
		);

		await fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
		expect([...ui.openRows].sort()).toEqual([...ids].sort());
		expect(within(rowOf('heroic-defend')).getByRole('button', { expanded: true })).toBeTruthy();

		await fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
		expect(ui.openRows).toEqual([]);
	});

	it('types the charges of a pool in edit mode, and the row does not act', async () => {
		const pool = { id: 'ragePool', label: 'Rage', current: 2, max: 3, need: 1, per: null };
		const { perform } = renderTab(
			dicePoolHero(),
			dicePoolContext({
				itemState: { ...dicePoolContext().itemState, rage: itemState({ pools: [pool] }) },
			}),
			{ editing: true },
		);
		expect(screen.queryByRole('button', { name: /row\.use.*Rage/ })).toBeNull();
		const field = within(rowOf('rage')).getByRole('spinbutton', { name: /usesOf/ });

		await fireEvent.input(field, { target: { value: '1' } });
		await fireEvent.blur(field);

		expect(perform).toHaveBeenCalledWith({ kind: 'setPoolCharges', poolId: 'ragePool', value: 1 });
	});

	it('gives HeroicAction and Item drag data, and stops a touch drag outside edit mode', async () => {
		renderTab();
		const setData = vi.fn();

		await fireEvent.dragStart(rowOf('heroic-defend'), { dataTransfer: { setData } });
		expect(JSON.parse(setData.mock.calls[0][1])).toMatchObject({
			type: 'HeroicAction',
			actionId: 'defend',
			actionType: 'reaction',
		});

		await fireEvent.dragStart(rowOf('greataxe'), { dataTransfer: { setData } });
		expect(JSON.parse(setData.mock.calls[1][1])).toEqual({
			type: 'Item',
			uuid: 'Actor.blankHero00000001.Item.greataxe',
		});

		await fireEvent.pointerDown(rowOf('greataxe'), { pointerType: 'touch' });
		const stopped = await fireEvent.dragStart(rowOf('greataxe'), { dataTransfer: { setData } });
		expect(stopped).toBe(false);
		expect(setData).toHaveBeenCalledTimes(2);
	});

	it('shows the reactions first in one column when it is not your turn', () => {
		renderTab(blankHero(), heroContext({ combat: heroTurn({ isTurn: false }) }), { columns: 1 });
		const headings = screen.getAllByRole('heading').map((heading) => heading.textContent);

		expect(headings[0]).toBe(`${ACTIONS}.groups.reactions`);
	});

	it('changes the UI state from its rows with no Svelte ownership warning', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { ui } = renderTab();

		await fireEvent.click(screen.getByRole('button', { name: chooseLabel(/defend/) }));
		await fireEvent.click(
			within(rowOf('heroic-defend')).getByRole('button', { name: `${REACTIONS}.defend.confirm` }),
		);
		await fireEvent.click(within(rowOf('greataxe')).getAllByRole('button')[0]);
		await fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
		revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });
		const step = await within(rowOf('bloodlust')).findByRole('group', {
			name: `${ACTIONS}.pickDice`,
		});
		await fireEvent.click(within(step).getAllByRole('button', { pressed: false })[0]);
		await fireEvent.click(within(step).getByRole('button', { name: `${ACTIONS}.spend` }));

		expect(warn.mock.calls.flat().join('\n')).not.toMatch(/ownership_invalid_mutation/);
		warn.mockRestore();
	});
});

describe('the Show menu of HeroActionsTab', () => {
	const ALL = `${ACTIONS}.showMenu.all`;
	const showButton = () => screen.getByRole('button', { name: /showMenu\.show / });
	const options = () =>
		within(screen.getByRole('menu', { name: `${ACTIONS}.showMenu.label` })).getAllByRole(
			'menuitemradio',
		);
	const names = () => options().map((option) => option.textContent?.trim());
	const pick = async (name: string) => {
		await fireEvent.click(showButton());
		await fireEvent.click(screen.getByRole('menuitemradio', { name }));
	};
	const headings = () => screen.getAllByRole('heading').map((heading) => heading.textContent);

	it('starts on All, shows one group alone, and goes back to All', async () => {
		renderTab();
		const all = headings();
		expect(showButton()).toHaveTextContent(ALL);
		expect(showButton()).not.toHaveClass('filtered');

		await pick(`${ACTIONS}.groups.features`);
		expect(headings()).toEqual([`${ACTIONS}.groups.features`]);
		expect(showButton()).toHaveTextContent(`${ACTIONS}.groups.features`);
		expect(showButton()).toHaveClass('filtered');

		await pick(ALL);
		expect(headings()).toEqual(all);
		expect(showButton()).not.toHaveClass('filtered');
	});

	it('opens and closes only the rows that show with Expand all', async () => {
		const { ui } = renderTab();
		ui.openRows = ['greataxe'];

		await pick(`${ACTIONS}.groups.heroic`);
		await fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));

		expect([...ui.openRows].sort()).toEqual(['greataxe', 'heroic-assess', 'heroic-move']);

		await fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
		expect(ui.openRows).toEqual(['greataxe']);
	});

	it('keeps the group when a choice step opens from outside in it', async () => {
		const { ui } = renderTab(dicePoolHero(), dicePoolContext({ combat: heroTurn() }));
		await pick(`${ACTIONS}.groups.features`);

		revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });
		await screen.findByRole('group', { name: `${ACTIONS}.pickDice` });

		expect(headings()).toEqual([`${ACTIONS}.groups.features`]);
	});

	it('goes back to All when a choice step opens from outside in a hidden group', async () => {
		const { ui } = renderTab(dicePoolHero(), dicePoolContext({ combat: heroTurn() }));
		await pick(`${ACTIONS}.groups.reactions`);

		revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });
		const step = await screen.findByRole('group', { name: `${ACTIONS}.pickDice` });
		expect(showButton()).toHaveTextContent(ALL);

		await fireEvent.click(within(step).getByRole('button', { name: `${ACTIONS}.cancel` }));
		expect(headings()).toContain(`${ACTIONS}.groups.weapons`);
	});

	it('keeps the group while a choice step is open in it', async () => {
		renderTab();
		await pick(`${ACTIONS}.groups.reactions`);

		await fireEvent.click(screen.getByRole('button', { name: chooseLabel(/defend/) }));

		expect(within(rowOf('heroic-defend')).getByRole('group')).toBeInTheDocument();
		expect(headings()).toEqual([`${ACTIONS}.groups.reactions`]);
	});

	it('goes back to All when outside code asks for a hidden row that is Unusable', async () => {
		const hero = dicePoolHero({ form: { name: 'Owl', canEnd: true } });
		hero.items = hero.items.map((item) =>
			item.id === 'bloodlust' ? { ...item, unusable: true } : item,
		);
		const { ui } = renderTab(hero);
		await pick(`${ACTIONS}.groups.reactions`);

		revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });

		await vi.waitFor(() => expect(ui.actionsGroup).toBe(ALL_ACTIONS));
	});

	it('keeps the picked die on All when the reactions come first', async () => {
		const context = dicePoolContext({ combat: heroTurn({ isTurn: false }) });
		const { ui } = renderTab(dicePoolHero(), context, { columns: 1 });
		await pick(`${ACTIONS}.groups.features`);
		revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });
		const step = await screen.findByRole('group', { name: `${ACTIONS}.pickDice` });
		await fireEvent.click(within(step).getAllByRole('button', { pressed: false })[0]);

		await pick(ALL);

		expect(headings()[0]).toBe(`${ACTIONS}.groups.reactions`);
		const shown = screen.getByRole('group', { name: `${ACTIONS}.pickDice` });
		expect(within(shown).getAllByRole('button', { pressed: true })).toHaveLength(1);
	});

	it('closes the open choice step of a row that the group hides', async () => {
		const { ui } = renderTab();
		await fireEvent.click(screen.getByRole('button', { name: chooseLabel(/defend/) }));

		await pick(`${ACTIONS}.groups.features`);

		expect(ui.choiceStep).toBeNull();
		expect(headings()).toEqual([`${ACTIONS}.groups.features`]);
	});

	it.each([1, 2] as const)(
		'keeps the picked die of a row that the group shows, in %i columns',
		async (columns) => {
			const { ui } = renderTab(dicePoolHero(), dicePoolContext({ combat: heroTurn() }), {
				columns,
			});
			revealIn(ui, { tab: 'actions', rowId: 'bloodlust', step: 'choice' });
			const step = await screen.findByRole('group', { name: `${ACTIONS}.pickDice` });
			await fireEvent.click(within(step).getAllByRole('button', { pressed: false })[0]);

			await pick(`${ACTIONS}.groups.features`);

			expect(headings()).toEqual([`${ACTIONS}.groups.features`]);
			const shown = screen.getByRole('group', { name: `${ACTIONS}.pickDice` });
			expect(within(shown).getAllByRole('button', { pressed: true })).toHaveLength(1);
		},
	);

	it('lists All and each group with rows, in the order of the list', async () => {
		const context = heroContext({ combat: heroTurn({ isTurn: false }) });
		renderTab(manaCaster(), context, { columns: 1 });
		const shown = headings();

		await fireEvent.click(showButton());

		expect(shown[0]).toBe(`${ACTIONS}.groups.reactions`);
		expect(names()).toEqual([ALL, ...shown]);
	});

	it('leaves out a group that has only a hint', async () => {
		const hero = blankHero({ form: { name: 'Owl', canEnd: true, unarmedStrikeUnusable: true } });
		hero.items = [weaponItem('sword', 'Sword', { equipped: false })];
		renderTab(hero, heroContext());
		expect(headings()).toContain(`${ACTIONS}.groups.weapons`);

		await fireEvent.click(showButton());

		expect(names()).toEqual([
			ALL,
			'Owl',
			`${ACTIONS}.groups.heroic`,
			`${ACTIONS}.groups.reactions`,
		]);
	});

	it('works with the keyboard: starts on the option that is on, moves, and Escape gives the focus back', async () => {
		renderTab();
		await fireEvent.click(showButton());
		expect(options()[0]).toHaveFocus();
		expect(options()[0]).toHaveAttribute('aria-checked', 'true');

		await fireEvent.keyDown(options()[0], { key: 'End' });
		expect(options().at(-1)).toHaveFocus();

		await fireEvent.keyDown(options().at(-1)!, { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();
		expect(showButton()).toHaveFocus();
	});

	it('closes with Shift+Tab, back on the button', async () => {
		renderTab();
		await fireEvent.click(showButton());

		await fireEvent.keyDown(options()[0], { key: 'Tab', shiftKey: true });

		expect(screen.queryByRole('menu')).toBeNull();
		expect(showButton()).toHaveFocus();
	});

	it('keeps the focus in the menu when the focused group goes', async () => {
		const { show } = renderTab(manaCaster(), heroContext({ combat: heroTurn() }));
		await fireEvent.click(showButton());
		screen.getByRole('menuitemradio', { name: `${ACTIONS}.groups.spells` }).focus();

		await show(heroActionsTab(manaCaster(), heroContext()));

		expect(options()[0]).toHaveFocus();
	});

	it('keeps the rows of one group in one column on a narrow tab', async () => {
		renderTab(dicePoolHero(), dicePoolContext(), { columns: 1 });

		await pick(`${ACTIONS}.groups.heroic`);

		expect(rowOf('heroic-move').closest('.split')).toBeNull();
	});

	it('puts the rows of one group in two columns on a wide tab', async () => {
		renderTab();
		const split = () => rowOf('heroic-move').closest('.split');
		expect(split()).toBeNull();

		await pick(`${ACTIONS}.groups.heroic`);

		expect(split()).toHaveStyle('--rows: 1');
	});

	it('keeps an attack sequence in one column', async () => {
		const owlForm = { formId: 'owlForm' };
		const hero = blankHero({ form: { id: 'owlForm', name: 'Owl', canEnd: true } });
		hero.items = [
			monsterAbility('sequence', 'Attack Sequence', 'attackSequence', owlForm),
			monsterAbility('beak', 'Beak', 'action', { ...owlForm, parentItemId: 'sequence' }),
			monsterAbility('talons', 'Talons', 'action', { ...owlForm, parentItemId: 'sequence' }),
		];
		renderTab(hero, heroContext());

		await pick('Owl');

		expect(rowOf('talons').closest('.split')).toHaveStyle('--rows: 3');
	});

	it('closes when the pointer or the focus goes elsewhere', async () => {
		renderTab();
		const elsewhere = screen.getByRole('button', { name: 'Expand all' });

		await fireEvent.click(showButton());
		await fireEvent.pointerDown(elsewhere);
		expect(screen.queryByRole('menu')).toBeNull();

		await fireEvent.click(showButton());
		await fireEvent.focusOut(options()[0], { relatedTarget: elsewhere });
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('goes back to All when combat ends, and stays there in the next combat', async () => {
		const { ui, show } = renderTab(manaCaster(), heroContext({ combat: heroTurn() }));
		await pick(`${ACTIONS}.groups.spells`);
		expect(headings()).toEqual([`${ACTIONS}.groups.spells`]);

		await show(heroActionsTab(manaCaster(), heroContext()));
		await vi.waitFor(() => expect(ui.actionsGroup).toBe(ALL_ACTIONS));
		expect(headings()).toContain(`${ACTIONS}.groups.weapons`);

		await show(heroActionsTab(manaCaster(), heroContext({ combat: heroTurn() })));
		expect(headings()).toContain(`${ACTIONS}.groups.weapons`);
	});
});

describe('HeroActionsTab while transformed', () => {
	it('puts Unarmed Strike and the Unusable weapons in a closed group under both columns', async () => {
		const hero = dicePoolHero({ form: { name: 'Owl', canEnd: true, unarmedStrikeUnusable: true } });
		hero.items = hero.items.map((item) =>
			item.id === 'greataxe' ? { ...item, unusable: true } : item,
		);
		const { perform } = renderTab(hero);
		const toggle = screen.getByRole('button', { name: /NIMBLE\.transformation\.unusable\.reason/ });

		expect(screen.getAllByRole('heading').at(-1)).toHaveTextContent(
			'NIMBLE.transformation.unusable.reason',
		);
		await fireEvent.click(toggle);

		expect(screen.getByText('Greataxe')).toBeInTheDocument();
		expect(screen.getByText('NIMBLE.ui.heroicActions.unarmedStrike')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /row\.use.*(Greataxe|unarmedStrike)/ })).toBeNull();
		expect(perform).not.toHaveBeenCalled();
	});
});
