import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InlineUseFixture } from '../../../../tests/fixtures/inlineUse.js';
import { UNUSABLE_REASON, type UnusableReason } from '../../actorTransformation/unusableReason.js';

const TOKEN = 'Scene.s.Token.pip';
const INFUSION = 'Item.infusion:infusion';

const requestDefend = vi.fn(async () => undefined);
const payDefendOption = vi.fn(async (_actor: unknown, pick: { rule: { id: string } }) => ({
	actorUuid: 'Actor.pip',
	ruleId: pick.rule.id,
}));
/** What the player does while the window is open; it gives the choice. */
let playerChooses: () => unknown = () => null;
let reactor: { actor: Record<string, unknown> } & Record<string, unknown>;

// Setup loads this module through game.ts, so a hoisted vi.mock would miss it.
let openDefendWindow: typeof import('../openDefendWindow.js').openDefendWindow;
let openDefendWindowOnNewestCard: typeof import('../openDefendWindow.js').openDefendWindowOnNewestCard;
let inlineUseFixture: typeof import('../../../../tests/fixtures/inlineUse.js').inlineUseFixture;

beforeAll(async () => {
	vi.resetModules();
	vi.doMock('#documents/dialogs/ChoiceDialog.svelte.js', () => ({
		default: class {
			render = vi.fn();
			promise = Promise.resolve(playerChooses());
		},
	}));
	vi.doMock('../defendReactors.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		defendReactors: () => [reactor],
	}));
	vi.doMock('../defendRequests.js', () => ({ requestDefend, applyAttackerEffects: vi.fn() }));
	vi.doMock('../defendOptionAttack.js', () => ({ offerDefendOptionAttacks: vi.fn() }));
	vi.doMock('../defendOptions.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		payDefendOption,
	}));
	({ openDefendWindow, openDefendWindowOnNewestCard } = await import('../openDefendWindow.js'));
	({ inlineUseFixture } = await import('../../../../tests/fixtures/inlineUse.js'));
});

/** A "When you Defend" tick of a class feature. */
const infusion = {
	id: 'infusion',
	type: 'defendOption',
	label: 'Infusion',
	parentDocument: {
		documentName: 'Item',
		uuid: 'Item.infusion',
		name: 'Infusion',
		type: 'feature',
		system: { featureType: 'class' },
		unusable: null as UnusableReason | null,
		getDomain: () => new Set(),
	},
	way: 'withDefend',
	attackDelivery: 'any',
	outcome: 'none',
	reminder: '',
	attackerEffectId: '',
	wholeRound: false,
	withInterpose: false,
	useItem: false,
	optionCost: {
		chargePoolIdentifier: '',
		chargeCost: 0,
		manaCost: 0,
		woundCost: 0,
		heroicReaction: '',
	},
	appliesTo: () => true,
	resolveArmorBonus: () => 2,
};

const card = {
	id: 'm1',
	flavor: 'Club',
	system: { activation: { targets: { attackType: 'reach' } } },
	isMinionGroupAttackCard: () => false,
	cardDamage: { preview: () => 10 },
};

let savedUser: unknown;

beforeEach(() => {
	const g = globalThis as Record<string, any>;
	savedUser = g.game.user;
	g.game.user = { isGM: true, id: 'gm' };
	vi.stubGlobal('fromUuidSync', () => null);
	requestDefend.mockClear();
	payDefendOption.mockClear();
	infusion.parentDocument.unusable = null;
	reactor = {
		actor: {
			uuid: 'Actor.pip',
			id: 'pip',
			name: 'Pip',
			type: 'character',
			system: { attributes: { armor: { value: 3 } } },
			rules: [infusion],
			effects: [],
		},
		targetTokenUuid: TOKEN,
		interposes: [],
		defend: null,
	};
});

afterEach(() => {
	(globalThis as Record<string, any>).game.user = savedUser;
	vi.unstubAllGlobals();
});

describe('the Defend window and a Form', () => {
	it('defends with the tick of a feature that the hero can use', async () => {
		playerChooses = () => ({ optionId: 'defend', ticks: [INFUSION] });

		await openDefendWindow(card as never, reactor.actor as never);

		expect(payDefendOption).toHaveBeenCalledTimes(1);
		expect(requestDefend).toHaveBeenCalledTimes(1);
	});

	it('refuses a tick of a feature that became Unusable while the window was open', async () => {
		// A Form starts: the actor's preparation marks the feature.
		playerChooses = () => {
			infusion.parentDocument.unusable = UNUSABLE_REASON;
			return { optionId: 'defend', ticks: [INFUSION] };
		};

		const reacted = await openDefendWindow(card as never, reactor.actor as never);

		expect(reacted).toBe(false);
		expect(payDefendOption).not.toHaveBeenCalled();
		expect(requestDefend).not.toHaveBeenCalled();
		expect(ui.notifications.warn).toHaveBeenCalledWith('Infusion: Unusable while transformed');

		playerChooses = () => {
			infusion.parentDocument.unusable = null;
			return { optionId: 'defend', ticks: [INFUSION] };
		};
		await openDefendWindow(card as never, reactor.actor as never);
		expect(requestDefend).toHaveBeenCalledTimes(1);
	});
});

describe('on an Inline Use', () => {
	let fixture: InlineUseFixture | undefined;
	let savedCombat: unknown;

	beforeEach(() => {
		const g = globalThis as Record<string, any>;
		savedCombat = g.game.combat;
		g.game.combat = { started: true, _stats: { createdTime: 0 }, combatants: [] };
	});

	afterEach(() => {
		fixture?.restore();
		(globalThis as Record<string, any>).game.combat = savedCombat;
	});

	it('opens the Defend window on an attack stored on an Inline Use', async () => {
		fixture = inlineUseFixture({ type: 'feature', flavor: 'Club', system: card.system });
		Object.assign(fixture.use, {
			isMinionGroupAttackCard: card.isMinionGroupAttackCard,
			cardDamage: card.cardDamage,
		});
		playerChooses = () => ({ optionId: 'defend', ticks: [] });

		expect(await openDefendWindowOnNewestCard(reactor.actor as never, 'defend')).toBe(true);

		expect(requestDefend).toHaveBeenCalledWith(expect.objectContaining({ messageId: 'inlineUse' }));
	});
});
