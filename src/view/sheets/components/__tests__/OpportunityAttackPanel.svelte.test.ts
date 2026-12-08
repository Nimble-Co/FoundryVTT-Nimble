import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { UNUSABLE_REASON, type UnusableReason } from '#utils/actorTransformation/unusableReason.js';
import { wolfForm } from '../../../../../tests/fixtures/actorTransformation.js';
import { resetHeroicGlobals } from '../../../../../tests/fixtures/heroicActions.js';
import type { NimbleCharacter } from '../../../../documents/actor/character.js';

const fireAttackEventsMock = vi.fn();
const dialogMock = vi.fn();
const damageRollMock = vi.fn();

// Setup loads this module through game.ts, so a hoisted vi.mock would miss it.
let createOpportunityAttackPanelState: typeof import('../OpportunityAttackPanel.svelte.js').createOpportunityAttackPanelState;

beforeAll(async () => {
	// The fresh import must share this file's Svelte runtime, or `$effect.root` does not hold it.
	const svelteRuntime = await import('svelte/internal/client');
	vi.resetModules();
	vi.doMock('svelte/internal/client', () => svelteRuntime);
	vi.doMock('#utils/lastsUntil/lastsUntilEvents.js', () => ({
		fireAttackEvents: fireAttackEventsMock,
	}));
	vi.doMock('../../../../dice/DamageRoll.js', () => ({ DamageRoll: damageRollMock }));
	vi.doMock('../../../../documents/dialogs/ItemActivationConfigDialog.svelte.js', () => ({
		default: dialogMock,
	}));
	vi.doMock('#utils/combat/opportunityAttackLines.js', () => ({
		opportunityAttackLines: () => [{ id: 'no-escape' }],
	}));
	vi.doMock('#utils/combat/grantedActionOffers.js', () => ({
		spendLineCharges: vi.fn(async () => undefined),
	}));
	vi.doMock('../../../../utils/damage/attackUtils.js', () => ({
		getUnarmedDamageFormula: () => '1',
		hasUnarmedProficiency: () => false,
	}));
	({ createOpportunityAttackPanelState } = await import('../OpportunityAttackPanel.svelte.js'));
});

let restore: () => void;

beforeEach(() => {
	restore = resetHeroicGlobals();
	// Foundry adds `map` to a Set.
	game.user.targets = Object.assign(new Set(), { map: () => [] }) as never;
	fireAttackEventsMock.mockClear();
	dialogMock.mockReset();
	damageRollMock.mockReset();
	damageRollMock.mockImplementation(function roll() {
		return { evaluate: vi.fn(), toJSON: () => ({}), isCritical: false, isMiss: false };
	});
});

afterEach(() => {
	restore();
});

function dialogResult(result: unknown) {
	dialogMock.mockImplementation(function dialog() {
		return { render: vi.fn(), promise: Promise.resolve(result) };
	});
}

function panelFor(actor: object, onUseReaction = vi.fn().mockResolvedValue(true)) {
	let panel!: ReturnType<typeof createOpportunityAttackPanelState>;
	const stop = $effect.root(() => {
		panel = createOpportunityAttackPanelState(
			() => actor as NimbleCharacter,
			() => false,
			() => false,
			() => false,
			() => false,
			() => onUseReaction,
			() => false,
			() => () => {},
		);
	});
	return { panel, stop };
}

function striker() {
	return {
		id: 'striker',
		name: 'Striker',
		type: 'character',
		getRollData: () => ({}),
		reactive: { items: [] },
	};
}

const despairLine = {
	key: 'self:despair',
	condition: 'despair',
	side: 'self',
	step: -1,
	on: true,
	name: 'Striker',
};

describe('OpportunityAttackPanel unarmed strike', () => {
	it('fires the attack event for the striker once', async () => {
		dialogResult({ rollMode: -1 });
		const actor = striker();
		const { panel, stop } = panelFor(actor);

		await panel.handleUnarmedStrike();
		stop();

		expect(ChatMessage.create).toHaveBeenCalledTimes(1);
		expect(ChatMessage.create).toHaveBeenCalledWith(
			expect.objectContaining({ flags: { [SYSTEM_ID]: { opportunityAttack: true } } }),
		);
		expect(fireAttackEventsMock).toHaveBeenCalledTimes(1);
		// The card of the strike hosts the lines of what the attack ends.
		expect(fireAttackEventsMock).toHaveBeenCalledWith(actor, { id: 'chat-message-id' });
	});

	it('does not end a Despair line itself: the attack event ends it', async () => {
		dialogResult({ rollMode: -1, conditionRollModes: [despairLine] });
		const actor = { ...striker(), toggleStatusEffect: vi.fn() };
		const { panel, stop } = panelFor(actor);

		await panel.handleUnarmedStrike();
		stop();

		expect(fireAttackEventsMock).toHaveBeenCalledWith(actor, { id: 'chat-message-id' });
		expect(actor.toggleStatusEffect).not.toHaveBeenCalled();
	});

	it('tells the rules about the strike, with its card and its targets', async () => {
		dialogResult({ rollMode: -1 });
		const goblin = { document: { uuid: 'Scene.s.Token.goblin' } };
		game.user.targets = new Set([goblin]) as never;
		const callAll = vi.spyOn(Hooks, 'callAll');
		const actor = striker();
		const { panel, stop } = panelFor(actor);

		await panel.handleUnarmedStrike();
		stop();

		const strikes = callAll.mock.calls.filter(([name]) => String(name) === 'nimble.unarmedStrike');
		callAll.mockRestore();
		expect(strikes).toEqual([
			['nimble.unarmedStrike', actor, { id: 'chat-message-id' }, { targets: [goblin] }],
		]);
	});

	it('fires nothing when the reaction is not spent', async () => {
		dialogResult({ rollMode: -1 });
		const callAll = vi.spyOn(Hooks, 'callAll');
		const { panel, stop } = panelFor(striker(), vi.fn().mockResolvedValue(false));

		await panel.handleUnarmedStrike();
		stop();

		const strikes = callAll.mock.calls.filter(([name]) => String(name) === 'nimble.unarmedStrike');
		callAll.mockRestore();
		expect(fireAttackEventsMock).not.toHaveBeenCalled();
		expect(strikes).toEqual([]);
	});

	it('is an opportunity attack on its card, with the lines of the allies', async () => {
		dialogResult({ rollMode: -1 });
		const { panel, stop } = panelFor(striker());

		await panel.handleUnarmedStrike();
		stop();

		expect(ChatMessage.create).toHaveBeenCalledWith(
			expect.objectContaining({
				flags: { nimble: { opportunityAttack: true } },
				system: expect.objectContaining({ grantedActionOffers: [{ id: 'no-escape' }] }),
			}),
		);
	});

	it('opens without the disadvantage with a rule that takes it from opportunity attacks', async () => {
		dialogResult({ rollMode: 0 });
		const actor = {
			...striker(),
			rules: [
				{
					type: 'attackRollMode',
					changeFor: (_origin: unknown, attack: { opportunityAttack?: boolean } = {}) =>
						attack.opportunityAttack
							? { advantage: 1, ignoreDisadvantage: false, label: 'F' }
							: null,
				},
			],
		};
		const { panel, stop } = panelFor(actor);

		await panel.handleUnarmedStrike();
		stop();

		expect(dialogMock).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.any(String),
			{ rollMode: 0 },
		);
	});
});

describe('OpportunityAttackPanel in a Form', () => {
	const weapon = (id: string) => ({
		id,
		name: id,
		type: 'object',
		system: { objectType: 'weapon', equipped: true, properties: { selected: [] } },
	});

	it('leaves out an Unusable weapon, and Unarmed Strike when it is Unusable', () => {
		const axe = { ...weapon('axe'), unusable: UNUSABLE_REASON as UnusableReason | null };
		const items = [weapon('sword'), axe];
		const actor = {
			...striker(),
			effects: [wolfForm({ unarmedStrike: false })],
			items,
			reactive: { items },
		};
		const { panel, stop } = panelFor(actor);

		const names = panel.meleeWeapons.map((item) => item.name);
		const unarmed = panel.showUnarmedStrike;
		stop();

		expect(names).toEqual(['sword']);
		expect(unarmed).toBe(false);

		axe.unusable = null;
		const after = panelFor({ ...actor, effects: [] });
		expect(after.panel.meleeWeapons.map((item) => item.name)).toEqual(['sword', 'axe']);
		expect(after.panel.showUnarmedStrike).toBe(true);
		after.stop();
	});

	it('refuses Unarmed Strike with the reason, before its window opens', async () => {
		const onUseReaction = vi.fn().mockResolvedValue(true);
		const actor: { effects: unknown[] } = {
			...striker(),
			effects: [wolfForm({ unarmedStrike: false })],
		};
		const { panel, stop } = panelFor(actor, onUseReaction);

		await panel.handleUnarmedStrike();
		stop();

		expect(dialogMock).not.toHaveBeenCalled();
		expect(onUseReaction).not.toHaveBeenCalled();
		expect(ui.notifications.warn).toHaveBeenCalledWith(
			'Unarmed Strike: Unusable while transformed',
		);

		dialogResult({ rollMode: -1 });
		actor.effects = [];
		const after = panelFor(actor, onUseReaction);
		await after.panel.handleUnarmedStrike();
		after.stop();
		expect(onUseReaction).toHaveBeenCalledTimes(1);
	});

	it('refuses Unarmed Strike when a Form starts while its window is open', async () => {
		const onUseReaction = vi.fn().mockResolvedValue(true);
		const actor: Record<string, unknown> = { ...striker(), effects: [] };
		dialogMock.mockImplementation(function dialog() {
			actor.effects = [wolfForm({ unarmedStrike: false })];
			return { render: vi.fn(), promise: Promise.resolve({ rollMode: -1 }) };
		});
		const { panel, stop } = panelFor(actor, onUseReaction);

		await panel.handleUnarmedStrike();
		stop();

		expect(onUseReaction).not.toHaveBeenCalled();
		expect(ChatMessage.create).not.toHaveBeenCalled();
	});
});
