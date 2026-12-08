import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InlineUseFixture } from '../../../../tests/fixtures/inlineUse.js';
import { UNUSABLE_REASON, type UnusableReason } from '../../actorTransformation/unusableReason.js';
import localize from '../../localize.js';

const TESSA = 'Scene.s.Token.tessa';
const BRAM = 'Scene.s.Token.bram';
const WINDBORNE = 'Actor.tessa.Item.windborne';
const FEARSOME_ITEM = 'Actor.tessa.Item.fearsome';
const ACTOR_TRANSFORM_EFFECT = 'Actor.tessa.ActiveEffect.form';
const ROW = `freeboth:${WINDBORNE}:windborne:w1`;
const FEARSOME_TICK = `${FEARSOME_ITEM}.ActiveEffect.fx:fearsome`;

/** What happened, in order. */
let log: string[] = [];
let playerChooses: () => unknown = () => null;
let reactor: Record<string, any>;
let canPay = true;
let withinRange = true;
let current: Record<string, any>;
let claimAnswer: 'granted' | 'refused' | 'noAnswer' = 'granted';

const requestDefend = vi.fn(async (_request: Record<string, unknown>) => {
	log.push('defend');
});
const payDefendOption = vi.fn(async (_actor: unknown, pick: { rule: { id: string } }) => {
	log.push(`pay:${pick.rule.id}`);
	return {
		actorUuid: 'Actor.tessa',
		ruleId: pick.rule.id,
		cost: { manaCost: 2 },
		paid: { mana: 2 },
	};
});
const requestIncomingAttackReaction = vi.fn(async ({ entryId }: { entryId: string }) => {
	log.push(`redirect:${entryId}`);
	return true;
});
const INTERPOSE_SPENT = { combatantId: 'c-tessa', reactionKeys: ['interpose'], actionsSpent: 1 };
const spendInterpose = vi.fn(async () => {
	log.push('spendInterpose');
	return { spent: INTERPOSE_SPENT };
});
const giveBack = vi.fn(async () => {
	log.push('giveBack');
});
const takeBackActorTransformation = vi.fn(async (_actor: unknown, effectId: string) => {
	log.push(`takeBack:${effectId}`);
});
const claimInterpose = vi.fn(async (_messageId: string, entryId: string) => {
	log.push(`claim:${entryId}`);
	return claimAnswer;
});
const releaseInterpose = vi.fn(async (_messageId: string, entryId: string) => {
	log.push(`release:${entryId}`);
	return true;
});
const takeBackUseCard = vi.fn(async (card: { id?: string } | null) => {
	log.push(`takeBackCard:${card?.id}`);
});
const areWithinSpaces = vi.fn(
	(_hero: unknown, _ally: unknown, _spaces: number, _overrides?: Map<string, object>) =>
		withinRange,
);

let openDefendWindow: typeof import('../openDefendWindow.js').openDefendWindow;
let openDefendWindowOnNewestCard: typeof import('../openDefendWindow.js').openDefendWindowOnNewestCard;
let inlineUseFixture: typeof import('../../../../tests/fixtures/inlineUse.js').inlineUseFixture;

// Setup loads this module through game.ts, so a hoisted vi.mock would miss it.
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
	vi.doMock('../../incomingReactions/incomingAttackReactions.js', () => ({
		requestIncomingAttackReaction,
	}));
	vi.doMock('../../../view/chat/components/spendInterpose.ts', () => ({ spendInterpose }));
	vi.doMock('../../cost/costLedger.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		giveBack,
	}));
	vi.doMock('../../cost/useCost.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		canPayUseCost: () => canPay,
	}));
	vi.doMock('../../actorTransformation/endActorTransformation.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		takeBackActorTransformation,
	}));
	vi.doMock('../../chat/takeBackUseCard.js', () => ({ takeBackUseCard }));
	vi.doMock('../claimInterpose.js', () => ({ claimInterpose, releaseInterpose }));
	vi.doMock('../../tokens/tokenAdjacency.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		areWithinSpaces,
	}));
	({ openDefendWindow, openDefendWindowOnNewestCard } = await import('../openDefendWindow.js'));
	({ inlineUseFixture } = await import('../../../../tests/fixtures/inlineUse.js'));
});

function defendRule(fields: Record<string, unknown>) {
	return {
		id: String(fields.id),
		type: 'defendOption',
		label: String(fields.id),
		parentDocument: {
			documentName: 'Item',
			uuid: `Item.${String(fields.id)}`,
			name: String(fields.id),
			type: 'feature',
			system: { featureType: 'class' },
			getDomain: () => new Set(),
		},
		way: 'withDefend',
		attackDelivery: 'any',
		outcome: 'none',
		reminder: '',
		attackerEffectId: '',
		wholeRound: false,
		withInterpose: false,
		alsoInterpose: false,
		useReroll: false,
		useItem: false,
		upcastArmor: 0,
		items: [],
		resolveInterposeRange: () => 0,
		optionCost: {
			chargePoolIdentifier: '',
			chargeCost: 1,
			manaCost: 0,
			woundCost: 0,
			actionCost: 0,
			heroicReaction: '',
		},
		appliesTo: () => true,
		resolveArmorBonus: () => 0,
		...fields,
	};
}

const windborne = defendRule({
	id: 'windborne',
	label: 'Windborne Protector',
	way: 'freeDefend',
	withInterpose: true,
	parentDocument: {
		documentName: 'Item',
		uuid: WINDBORNE,
		name: 'Windborne Protector',
		type: 'feature',
		system: { featureType: 'class' },
		getDomain: () => new Set(),
	},
	resolveInterposeRange: () => 12,
	items: [{ identifier: 'fearsome-beast', name: 'Fearsome Beast', img: null, uuid: null }],
	optionCost: {
		chargePoolIdentifier: 'windborne-protector',
		chargeCost: 1,
		manaCost: 2,
		woundCost: 0,
		actionCost: 1,
		heroicReaction: '',
	},
});

/** The Fearsome tick on an effect: on the item before the shift, or on the hero's Form after it. */
function fearsomeOn(effect: Record<string, any>) {
	const tick = defendRule({
		id: 'fearsome',
		label: 'Fearsome',
		useReroll: true,
		alsoInterpose: true,
		parentDocument: effect,
	});
	effect.rules = new Map([['fearsome', tick]]);
	return tick;
}

function fearsomeItem() {
	const effect = {
		id: 'fx',
		uuid: `${FEARSOME_ITEM}.ActiveEffect.fx`,
		documentName: 'ActiveEffect',
		name: 'Fearsome Beast',
		transfer: false,
		system: {
			transformation: {
				creatureChoice: 'none',
				none: { size: 'large' },
				numbers: { size: 'form' },
			},
		},
	};
	fearsomeOn(effect);
	return {
		id: 'fearsome',
		uuid: FEARSOME_ITEM,
		name: 'Fearsome Beast',
		type: 'feature',
		system: { identifier: 'fearsome-beast', featureType: 'class' },
		effects: [effect],
	};
}

const actorTransformEffect = (id: string, name: string, identifier: string) => ({
	id,
	uuid: `Actor.tessa.ActiveEffect.${id}`,
	documentName: 'ActiveEffect',
	name,
	active: true,
	system: { form: { creature: { name }, identifier } },
});

/** Tessa, who knows Fearsome Beast. Its use starts the Form, with the Fearsome tick and Armor 6. */
function tessa() {
	const actor: Record<string, any> = {
		uuid: 'Actor.tessa',
		id: 'tessa',
		name: 'Tessa',
		type: 'character',
		system: { attributes: { armor: { value: 5 } }, cannotUse: [] },
		rules: [windborne],
		items: [fearsomeItem()],
		effects: [],
	};
	actor.prepareItemUse = vi.fn(async (_id: string, options: { onUsed?: () => void }) => {
		log.push('prepare');
		return {
			finish: async () => {
				log.push('form');
				options.onUsed?.();
				const form = actorTransformEffect('form', 'Fearsome Beast', 'fearsome-beast');
				actor.effects = [form];
				actor.rules = [windborne, fearsomeOn(form)];
				actor.system.cannotUse = [];
				actor.system.attributes.armor.value = 6;
				return { id: 'fearsome-card', system: {} };
			},
		};
	});
	return actor;
}

const entryFor = (id: string, fields: Record<string, unknown> = {}) => ({
	id,
	kind: 'redirectToSelf',
	source: 'baseline',
	actorUuid: 'Actor.tessa',
	tokenUuid: TESSA,
	targetTokenUuid: BRAM,
	label: '',
	ruleId: '',
	itemUuid: '',
	used: false,
	...fields,
});
const ownEntry = entryFor('w1', {
	source: 'rule',
	ruleId: 'windborne',
	itemUuid: WINDBORNE,
	label: 'Windborne Protector',
});

const card = {
	id: 'm1',
	flavor: 'Rip Apart',
	system: { activation: { targets: { attackType: 'reach' } } },
	isMinionGroupAttackCard: () => false,
	cardDamage: { preview: () => 7 },
};

/** A token on a gridless scene, as the range check reads it. */
function token(id: string, x: number) {
	const place = { x, y: 0, width: 1, height: 1, depth: 1, shape: 0 };
	const document = {
		id,
		...place,
		_source: place,
		parent: { grid: { isGridless: true } },
		getCenterPoint: (at: typeof place) => ({ x: at.x + at.width * 50, y: at.y + at.height * 50 }),
		getSnappedPosition: (at: typeof place) => at,
	};
	return Object.assign(document, { object: { document } });
}

const combatant = {
	id: 'c-tessa',
	tokenId: 'tessa',
	actorId: 'tessa',
	system: { actions: { base: { current: 3, max: 3 }, heroic: {} as Record<string, boolean> } },
};

let savedUser: unknown;

beforeEach(() => {
	const g = globalThis as Record<string, any>;
	savedUser = g.game.user;
	g.game.user = { isGM: true, id: 'gm' };
	log = [];
	canPay = true;
	claimAnswer = 'granted';
	withinRange = true;
	combatant.system.actions.heroic = {};
	const tokens: Record<string, unknown> = {
		[TESSA]: token('tessa', 0),
		[BRAM]: token('bram', 600),
	};
	vi.stubGlobal('fromUuidSync', (uuid: string) => tokens[uuid] ?? null);
	current = {
		id: 'm1',
		system: {
			targets: [TESSA],
			incomingReactions: [
				{ ...ownEntry },
				{
					id: 'r1',
					kind: 'reroll',
					used: false,
					itemUuid: ACTOR_TRANSFORM_EFFECT,
					ruleId: 'reroll',
					targetTokenUuid: TESSA,
				},
			],
		},
	};
	vi.stubGlobal('game', {
		...g.game,
		user: { isGM: true, id: 'gm' },
		messages: { get: () => current },
		combat: {
			started: true,
			combatants: {
				find: (test: (each: unknown) => boolean) => [combatant].find(test),
				get: (id: string) => (id === combatant.id ? combatant : undefined),
			},
			updateEmbeddedDocuments: vi.fn(async (_type: string, [update]: Record<string, unknown>[]) => {
				for (const [path, value] of Object.entries(update)) {
					if (path === '_id') continue;
					const word = value === true ? 'back' : 'used';
					log.push(`${word}:${path.split('.').at(-1)?.replace('Available', '')}`);
					foundry.utils.setProperty(combatant, path, value);
				}
			}),
		},
	});
	for (const mock of [
		requestDefend,
		payDefendOption,
		requestIncomingAttackReaction,
		spendInterpose,
		claimInterpose,
	]) {
		mock.mockClear();
	}
	reactor = {
		actor: tessa(),
		targetTokenUuid: null,
		interposes: [entryFor('n1'), ownEntry],
		defend: null,
	};
});

afterEach(() => {
	vi.unstubAllGlobals();
	(globalThis as Record<string, any>).game.user = savedUser;
});

describe('a row with its own Interpose that uses a Form first', () => {
	it('makes the choices, checks, spends once, starts the Form, Interposes, then Defends with the Form', async () => {
		playerChooses = () => ({ optionId: ROW, ticks: [FEARSOME_TICK] });

		const reacted = await openDefendWindow(card as never, reactor.actor as never);

		expect(reacted).toBe(true);
		expect(log).toEqual([
			'prepare',
			'claim:w1',
			'pay:windborne',
			'form',
			'used:interpose',
			'redirect:w1',
			'used:defend',
			'defend',
			'redirect:r1',
		]);
		expect(reactor.actor.prepareItemUse).toHaveBeenCalledWith(
			'fearsome',
			expect.objectContaining({
				free: expect.objectContaining({ of: ['action', 'uses'], host: { cardId: 'm1' } }),
			}),
		);
		expect(requestDefend).toHaveBeenCalledWith(
			expect.objectContaining({
				tokenUuid: TESSA,
				armor: 6,
				way: 'free',
				reactionKeys: ['defend'],
				options: [
					expect.objectContaining({ ruleId: 'windborne' }),
					expect.objectContaining({ ruleId: 'fearsome', itemUuid: ACTOR_TRANSFORM_EFFECT }),
				],
			}),
		);
	});

	it('checks the range with the size of the Form, from where the token is now', async () => {
		playerChooses = () => ({ optionId: ROW, ticks: [] });

		await openDefendWindow(card as never, reactor.actor as never);

		const [hero, ally, spaces, overrides] = areWithinSpaces.mock.calls[0];
		expect([(hero as any).document.id, (ally as any).document.id, spaces]).toEqual([
			'tessa',
			'bram',
			12,
		]);
		expect(overrides?.get('tessa')).toMatchObject({ width: 2, height: 2 });
	});

	describe('spends nothing and starts no Form', () => {
		const nothingSpent = () => {
			expect(log.filter((step) => step !== 'prepare')).toEqual([]);
			expect(requestDefend).not.toHaveBeenCalled();
		};

		it('when the player closes the window', async () => {
			playerChooses = () => null;

			expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
			expect(log).toEqual([]);
		});

		it("when the player cancels the Form's own window", async () => {
			playerChooses = () => ({ optionId: ROW, ticks: [] });
			reactor.actor.prepareItemUse = vi.fn(async () => {
				log.push('prepare');
				return null;
			});

			expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
			nothingSpent();
		});

		it.each([
			['the cost cannot be paid', () => (canPay = false)],
			['the ally is out of range', () => (withinRange = false)],
			['another hero took this Interpose', () => (current.system.incomingReactions[0].used = true)],
			[
				'the Interpose was used this round while the window was open',
				() => (combatant.system.actions.heroic.interposeAvailable = false),
			],
		])('when %s', async (_case, makeItFail) => {
			playerChooses = () => {
				makeItFail();
				return { optionId: ROW, ticks: [] };
			};

			expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
			nothingSpent();
			expect(ui.notifications.warn).toHaveBeenCalled();
		});
	});

	it('works in Beast of Nightmares, whose Cannot use ends with that Form', async () => {
		reactor.actor.effects = [
			actorTransformEffect('nightmare', 'Beast of Nightmares', 'beast-of-nightmares'),
		];
		reactor.actor.system.cannotUse = [
			{ actions: ['defend', 'interpose'], source: 'Beast of Nightmares', formId: 'nightmare' },
		];
		playerChooses = () => ({ optionId: ROW, ticks: [] });

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(true);
		expect(log).toContain('defend');
	});

	it('is stopped by a Cannot use rule from anything else', async () => {
		reactor.actor.system.cannotUse = [{ actions: ['defend'], source: 'Heavy Chains' }];
		playerChooses = () => ({ optionId: ROW, ticks: [] });

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
		expect(log).toEqual([]);
	});

	it('gives the cost back, takes back the Form, and leaves the Interpose open, when the Interpose cannot be sent', async () => {
		playerChooses = () => ({ optionId: ROW, ticks: [] });
		requestIncomingAttackReaction.mockImplementationOnce(async () => false);

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
		expect(log).toEqual([
			'prepare',
			'claim:w1',
			'pay:windborne',
			'form',
			'used:interpose',
			'giveBack',
			'takeBack:form',
			'takeBackCard:fearsome-card',
			'release:w1',
			'back:interpose',
		]);
		expect(requestDefend).not.toHaveBeenCalled();
	});

	it('claims the Interpose first: a refused claim leaves the hero in the Form they were in, with nothing spent', async () => {
		const beforeForm = actorTransformEffect('pack', 'Beast of the Pack', 'beast-of-the-pack');
		reactor.actor.effects = [beforeForm];
		claimAnswer = 'refused';
		playerChooses = () => ({ optionId: ROW, ticks: [] });

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
		expect(log).toEqual(['prepare', 'claim:w1']);
		expect(reactor.actor.effects).toEqual([beforeForm]);
		expect(payDefendOption).not.toHaveBeenCalled();
		expect(giveBack).not.toHaveBeenCalled();
		expect(requestIncomingAttackReaction).not.toHaveBeenCalled();
		expect(requestDefend).not.toHaveBeenCalled();
	});

	it('spends nothing, and says so, when the GM does not answer the claim', async () => {
		const warn = vi.fn();
		vi.stubGlobal('ui', { notifications: { warn, info: vi.fn(), error: vi.fn() } });
		claimAnswer = 'noAnswer';
		playerChooses = () => ({ optionId: ROW, ticks: [] });

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
		expect(log).toEqual(['prepare', 'claim:w1']);
		expect(warn).toHaveBeenCalledWith(localize('NIMBLE.chat.defend.claimNoAnswer'));
	});

	it('gives the claim back when the row cannot pay after the GM grants it', async () => {
		playerChooses = () => ({ optionId: ROW, ticks: [] });
		payDefendOption.mockImplementationOnce(async () => {
			log.push('pay:windborne');
			return null as never;
		});

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
		expect(log).toEqual(['prepare', 'claim:w1', 'pay:windborne', 'release:w1']);
	});

	it('gives the cost back when the Form does not start', async () => {
		playerChooses = () => ({ optionId: ROW, ticks: [] });
		reactor.actor.prepareItemUse = vi.fn(async () => ({ finish: async () => null }));

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(false);
		expect(log).toEqual(['claim:w1', 'pay:windborne', 'giveBack', 'release:w1']);
	});
});

describe('an Interpose the GM refuses', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	/** The GM refuses the Interpose 10 ms after the request, through the real refusal hook. */
	async function refuseAfterSend() {
		const { CARD_REQUEST_REJECTED_HOOK } = await import('../../chat/cardOperations.js');
		const listeners = new Map<number, { hook: string; fn: (payload: unknown) => void }>();
		let nextId = 0;
		vi.stubGlobal('Hooks', {
			on: (hook: string, fn: (payload: unknown) => void) => {
				nextId += 1;
				listeners.set(nextId, { hook, fn });
				return nextId;
			},
			off: (_hook: string, id: number) => listeners.delete(id),
			callAll: (hook: string, payload: unknown) => {
				for (const each of [...listeners.values()]) if (each.hook === hook) each.fn(payload);
			},
		});
		const warn = vi.fn();
		vi.stubGlobal('ui', { notifications: { warn, info: vi.fn(), error: vi.fn() } });
		vi.useFakeTimers();
		current.system.targets = [BRAM];
		requestIncomingAttackReaction.mockImplementationOnce(async ({ entryId }) => {
			log.push(`redirect:${entryId}`);
			setTimeout(() => {
				(Hooks as unknown as { callAll(hook: string, payload: unknown): void }).callAll(
					CARD_REQUEST_REJECTED_HOOK,
					{
						messageId: 'm1',
						entryId,
						userId: 'gm',
						reasonKey: 'NIMBLE.chat.incomingReactions.useFailed',
					},
				);
			}, 10);
			return true;
		});
		return warn;
	}

	async function useWindow(): Promise<boolean | null> {
		let reacted: boolean | null = null;
		const using = openDefendWindow(card as never, reactor.actor as never).then((result) => {
			reacted = result;
		});
		await vi.advanceTimersByTimeAsync(100);
		const early = reacted;
		await vi.advanceTimersByTimeAsync(5000);
		await using;
		return early;
	}

	it('stops at once when the refusal comes, with no Defend and no wait for the card', async () => {
		const warn = await refuseAfterSend();
		const paragon = defendRule({ id: 'paragon', way: 'freeDefend', withInterpose: true });
		reactor = {
			actor: { ...tessa(), rules: [paragon] },
			targetTokenUuid: null,
			interposes: [entryFor('n1')],
			defend: null,
		};
		playerChooses = () => ({ optionId: 'freeboth:Item.paragon:paragon:n1', ticks: [] });

		expect(await useWindow()).toBe(false);
		expect(log).toEqual(['spendInterpose', 'redirect:n1']);
		expect(requestDefend).not.toHaveBeenCalled();
		expect(warn).not.toHaveBeenCalled();
	});

	it('a row with its own Interpose gives back its cost and takes back the Form it started', async () => {
		await refuseAfterSend();
		playerChooses = () => ({ optionId: ROW, ticks: [] });

		expect(await useWindow()).toBe(false);
		expect(requestIncomingAttackReaction).toHaveBeenCalledWith(
			expect.objectContaining({
				entryId: 'w1',
				spent: { combatantId: 'c-tessa', reactionKeys: ['interpose'], actionsSpent: 0 },
			}),
		);
		expect(giveBack).toHaveBeenCalledWith(reactor.actor, {
			cost: { manaCost: 2 },
			paid: { mana: 2 },
		});
		expect(log).toEqual([
			'prepare',
			'claim:w1',
			'pay:windborne',
			'form',
			'used:interpose',
			'redirect:w1',
			'giveBack',
			'takeBack:form',
			'takeBackCard:fearsome-card',
			'release:w1',
		]);
		expect(requestDefend).not.toHaveBeenCalled();
	});

	it('Interpose and Defend: sends what the Interpose spent, so the GM can give it back, and spends no Defend', async () => {
		await refuseAfterSend();
		reactor = { actor: tessa(), targetTokenUuid: null, interposes: [entryFor('n1')], defend: null };
		playerChooses = () => ({ optionId: 'both:n1', ticks: [] });

		expect(await useWindow()).toBe(false);
		expect(requestIncomingAttackReaction).toHaveBeenCalledWith(
			expect.objectContaining({ entryId: 'n1', spent: INTERPOSE_SPENT }),
		);
		expect(log).toEqual(['spendInterpose', 'redirect:n1']);
		expect(requestDefend).not.toHaveBeenCalled();
	});
});

describe('the other free rows keep their results', () => {
	it('a free Defend with the normal Interpose: the Interpose, then the row, then the Defend', async () => {
		const paragon = defendRule({ id: 'paragon', way: 'freeDefend', withInterpose: true });
		reactor = {
			actor: { ...tessa(), rules: [paragon] },
			targetTokenUuid: null,
			interposes: [entryFor('n1')],
			defend: null,
		};
		playerChooses = () => ({ optionId: 'freeboth:Item.paragon:paragon:n1', ticks: [] });

		expect(await openDefendWindow(card as never, reactor.actor as never)).toBe(true);
		expect(log).toEqual(['spendInterpose', 'redirect:n1', 'pay:paragon', 'used:defend', 'defend']);
		expect(requestDefend).toHaveBeenCalledWith(
			expect.objectContaining({
				armor: 5,
				way: 'free',
				options: [expect.objectContaining({ ruleId: 'paragon' })],
			}),
		);
	});

	describe('a free Defend with the normal Interpose that uses its own item, such as a spell', () => {
		function spellRow(finish: () => Promise<unknown>) {
			const actor = tessa();
			const shield = defendRule({
				id: 'shield',
				way: 'freeDefend',
				withInterpose: true,
				useItem: true,
				upcastArmor: 2,
				item: { id: 'shield', actor },
			});
			actor.rules = [shield];
			actor.prepareItemUse = vi.fn(async () => {
				log.push('prepare');
				return { finish };
			});
			reactor = { actor, targetTokenUuid: null, interposes: [entryFor('n1')], defend: null };
			playerChooses = () => ({ optionId: 'freeboth:Item.shield:shield:n1', ticks: [] });
			return actor;
		}

		it('makes the choices of the spell before the Interpose is spent', async () => {
			const actor = spellRow(async () => {
				log.push('cast');
				return { system: { upcast: { upcastSteps: 1 } } };
			});

			expect(await openDefendWindow(card as never, actor as never)).toBe(true);
			expect(log).toEqual([
				'prepare',
				'spendInterpose',
				'redirect:n1',
				'cast',
				'used:defend',
				'defend',
			]);
			expect(actor.prepareItemUse).toHaveBeenCalledWith('shield', { answersCardId: 'm1' });
			expect(requestDefend).toHaveBeenCalledWith(expect.objectContaining({ armorBonus: 2 }));
		});

		it('spends no Interpose when the player cancels the spell', async () => {
			const actor = spellRow(async () => null);
			actor.prepareItemUse = vi.fn(async () => {
				log.push('prepare');
				return null;
			});

			expect(await openDefendWindow(card as never, actor as never)).toBe(false);
			expect(log).toEqual(['prepare']);
		});
	});
});

describe('a Defend with the tick of a class feature', () => {
	const PIP_TOKEN = 'Scene.s.Token.pip';
	const INFUSION = 'Item.infusion:infusion';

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

	const clubCard = {
		id: 'm1',
		flavor: 'Club',
		system: { activation: { targets: { attackType: 'reach' } } },
		isMinionGroupAttackCard: () => false,
		cardDamage: { preview: () => 10 },
	};

	let savedPipUser: unknown;

	beforeEach(() => {
		// These cases use the setup game, not the combat and card of the Interpose cases above.
		vi.unstubAllGlobals();
		const g = globalThis as Record<string, any>;
		savedPipUser = g.game.user;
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
			targetTokenUuid: PIP_TOKEN,
			interposes: [],
			defend: null,
		};
	});

	afterEach(() => {
		(globalThis as Record<string, any>).game.user = savedPipUser;
		vi.unstubAllGlobals();
	});

	describe('the Defend window and a Form', () => {
		it('defends with the tick of a feature that the hero can use', async () => {
			playerChooses = () => ({ optionId: 'defend', ticks: [INFUSION] });

			await openDefendWindow(clubCard as never, reactor.actor as never);

			expect(payDefendOption).toHaveBeenCalledTimes(1);
			expect(requestDefend).toHaveBeenCalledTimes(1);
		});

		it('refuses a tick of a feature that became Unusable while the window was open', async () => {
			// A Form starts: the actor's preparation marks the feature.
			playerChooses = () => {
				infusion.parentDocument.unusable = UNUSABLE_REASON;
				return { optionId: 'defend', ticks: [INFUSION] };
			};

			const reacted = await openDefendWindow(clubCard as never, reactor.actor as never);

			expect(reacted).toBe(false);
			expect(payDefendOption).not.toHaveBeenCalled();
			expect(requestDefend).not.toHaveBeenCalled();
			expect(ui.notifications.warn).toHaveBeenCalledWith('Infusion: Unusable while transformed');

			playerChooses = () => {
				infusion.parentDocument.unusable = null;
				return { optionId: 'defend', ticks: [INFUSION] };
			};
			await openDefendWindow(clubCard as never, reactor.actor as never);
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
			fixture = inlineUseFixture({ type: 'feature', flavor: 'Club', system: clubCard.system });
			Object.assign(fixture.use, {
				isMinionGroupAttackCard: clubCard.isMinionGroupAttackCard,
				cardDamage: clubCard.cardDamage,
			});
			playerChooses = () => ({ optionId: 'defend', ticks: [] });

			expect(await openDefendWindowOnNewestCard(reactor.actor as never, 'defend')).toBe(true);

			expect(requestDefend).toHaveBeenCalledWith(
				expect.objectContaining({ messageId: 'inlineUse' }),
			);
		});
	});
});
