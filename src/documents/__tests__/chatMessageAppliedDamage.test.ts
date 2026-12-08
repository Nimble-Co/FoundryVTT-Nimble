import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { requestApplyCardDamage } from '#utils/chat/applyCardDamageRequest.js';
import localize from '#utils/localize.ts';
import { type InlineUseFixture, inlineUseFixture } from '../../../tests/fixtures/inlineUse.js';
import { inlineUseOfClass } from '../../../tests/fixtures/nimbleInlineUse.js';
import { NimbleChatMessage } from '../chatMessage.js';

const TOKEN = 'Scene.scene.Token.goblin';
const OTHER = 'Scene.scene.Token.orc';

type TestGlobals = {
	fromUuidSync: ReturnType<typeof vi.fn>;
	game: {
		user: { isGM?: boolean; id?: string };
		users?: { activeGM?: { id?: string } | null; get?: (id: string) => unknown };
		socket?: { emit: ReturnType<typeof vi.fn> };
		messages?: { get: (id: string) => unknown };
	};
	Hooks: { call: ReturnType<typeof vi.fn>; callAll: ReturnType<typeof vi.fn> };
	ui: { notifications: { info: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> } };
};

function globals() {
	return globalThis as unknown as TestGlobals;
}

function createTarget(
	config: { hp?: number; temp?: number; immunities?: string[]; bank?: number; name?: string } = {},
) {
	const hp = config.hp ?? 30;
	const actor = {
		name: config.name ?? 'Goblin',
		isOwner: false,
		applyDamage: vi.fn(async (amount: number) => {
			const pool = actor.system.attributes.hp;
			const fromTemp = Math.min(pool.temp, amount);
			pool.temp -= fromTemp;
			pool.value = Math.max(0, pool.value - (amount - fromTemp));
		}),
		setCurrentHP: vi.fn(async (value: number) => {
			actor.system.attributes.hp.value = value;
		}),
		setTempHP: vi.fn(async (value: number) => {
			actor.system.attributes.hp.temp = value;
		}),
		testUserPermission: vi.fn((_user: { id?: string }) => false),
		deleteEmbeddedDocuments: vi.fn().mockResolvedValue(undefined),
		system: {
			attributes: {
				armor: 'none',
				hp: { value: hp, temp: config.temp ?? 0, max: hp },
				damageResistances: [],
				damageImmunities: config.immunities ?? [],
				damageVulnerabilities: [],
			},
			damageReductions: [],
		},
		effects: config.bank
			? [
					{
						id: 'banked-effect',
						disabled: false,
						flags: { [SYSTEM_ID]: { bankedDamageReduction: config.bank } },
					},
				]
			: [],
	};
	return actor;
}

function damageNode(id: string, damageType: string, total: number) {
	return {
		id,
		type: 'damage',
		damageType,
		formula: String(total),
		canCrit: false,
		canMiss: false,
		parentNode: null,
		parentContext: null,
		roll: {
			class: 'Roll',
			formula: String(total),
			total,
			evaluated: true,
			options: {},
			terms: [{ class: 'NumericTerm', number: total, evaluated: true, options: {} }],
		},
		on: {
			hit: [
				{
					id: `${id}-hit`,
					type: 'damageOutcome',
					outcome: 'fullDamage',
					parentNode: id,
					parentContext: 'hit',
				},
			],
		},
	};
}

function createCard(targets: string[] = [TOKEN], total = 8) {
	const card = new NimbleChatMessage({
		id: 'msg-applied',
		type: 'spell',
		system: {
			targets,
			isCritical: false,
			isMiss: false,
			activation: { effects: [damageNode('slash', 'slashing', total)] },
		},
	} as unknown as ChatMessage.CreateData);
	return card;
}

function rememberUpdates(card: NimbleChatMessage) {
	card.update = vi.fn(async (changes: Record<string, unknown>) => {
		const value = changes['system.appliedDamage'];
		if (value instanceof foundry.data.operators.ForcedDeletion) {
			delete (card.system as { appliedDamage?: unknown }).appliedDamage;
		} else if (value) {
			(card.system as { appliedDamage?: unknown }).appliedDamage = value;
		}
		const system = card.system as Record<string, unknown>;
		for (const key of ['damageAppliedTo', 'damageApplied']) {
			if (`system.${key}` in changes) system[key] = changes[`system.${key}`];
		}
		return card;
	}) as never;
	return card;
}

describe('applied damage on an activation card', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		globals().fromUuidSync = vi.fn();
		globals().game.user = { isGM: true, id: 'gm-user' };
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	it('records the amount removed, the token, and the HP before and after', async () => {
		const actor = createTarget({ hp: 30, name: 'Goblin' });
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const card = rememberUpdates(createCard());

		await card.applyAllDamage();

		const record = (card.system as { appliedDamage?: { appliedAt: number } }).appliedDamage;
		expect(record?.appliedAt).toEqual(expect.any(Number));
		expect(card.appliedDamageFor(TOKEN)).toEqual({
			uuid: TOKEN,
			tokenName: 'Goblin',
			amount: 8,
			previousHp: 30,
			newHp: 22,
			previousTempHp: 0,
			newTempHp: 0,
		});
		expect(card.isDamageApplied()).toBe(true);
		expect(card.cardDamage.canApplyAll()).toBe(false);
	});

	it('keeps the recorded amount when armor changes afterwards', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const card = rememberUpdates(createCard([TOKEN], 4));
		const preview = card.cardDamage.breakdown(TOKEN)?.total;

		await card.applyAllDamage();
		actor.system.attributes.armor = 'heavy';

		expect(card.cardDamage.breakdown(TOKEN)?.total).not.toBe(preview);
		expect(card.appliedDamageFor(TOKEN)?.amount).toBe(preview);
	});

	it('records 0 for a target the attack could not hurt, and nothing when it was never applied', async () => {
		const immune = createTarget({ immunities: ['slashing'], name: 'Wraith' });
		const hurt = createTarget({ name: 'Goblin' });
		globals().fromUuidSync.mockImplementation((uuid: string) => {
			if (uuid === TOKEN) return { name: 'Wraith', actor: immune };
			if (uuid === OTHER) return { name: 'Goblin', actor: hurt };
			return null;
		});
		const fresh = createCard([TOKEN, OTHER]);
		expect(fresh.appliedDamageFor(TOKEN)).toBeNull();
		expect(fresh.isDamageApplied()).toBe(false);

		const card = rememberUpdates(createCard([TOKEN, OTHER]));
		await card.applyAllDamage();

		expect(immune.applyDamage).not.toHaveBeenCalled();
		expect(hurt.applyDamage).toHaveBeenCalledWith(8);
		expect(card.appliedDamageFor(TOKEN)).toMatchObject({ amount: 0, tokenName: 'Wraith' });
		expect(card.appliedDamageFor(OTHER)).toMatchObject({ amount: 8, tokenName: 'Goblin' });
	});

	it('does not record an attack that never removes HP', async () => {
		const actor = createTarget({ immunities: ['slashing'] });
		globals().fromUuidSync.mockReturnValue({ name: 'Wraith', actor });
		const card = rememberUpdates(createCard());

		await card.applyAllDamage();

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(card.isDamageApplied()).toBe(false);
		expect(card.update).not.toHaveBeenCalled();
	});

	it('refuses a second apply, and says why', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const card = rememberUpdates(createCard());

		await card.applyAllDamage();
		await card.applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledTimes(1);
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.damageAlreadyApplied'),
		);
	});

	it('records a bank that absorbs the attack, and does not spend the bank again', async () => {
		const actor = createTarget({ bank: 20 });
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const card = rememberUpdates(createCard());

		await card.applyAllDamage();

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
		expect(card.appliedDamageFor(TOKEN)).toMatchObject({ amount: 0, previousHp: 30, newHp: 30 });

		await card.applyAllDamage();

		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.damageAlreadyApplied'),
		);
	});

	it('records each token, and undo restores the HP from before either hit', async () => {
		const actor = createTarget({ hp: 30 });
		globals().fromUuidSync.mockImplementation((uuid: string) => {
			if (uuid === TOKEN) return { name: 'Left', actor };
			if (uuid === OTHER) return { name: 'Right', actor };
			return null;
		});
		const card = rememberUpdates(createCard([TOKEN, OTHER], 10));

		await card.applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledTimes(2);
		expect(card.appliedDamageFor(TOKEN)).toMatchObject({ previousHp: 30, newHp: 20, amount: 10 });
		expect(card.appliedDamageFor(OTHER)).toMatchObject({ previousHp: 20, newHp: 10, amount: 10 });

		await card.undoAppliedDamage();

		expect(actor.setCurrentHP).toHaveBeenCalledTimes(1);
		expect(actor.setCurrentHP).toHaveBeenCalledWith(30);
		expect(card.isDamageApplied()).toBe(false);
		expect(card.cardDamage.canApplyAll()).toBe(true);
		expect(globals().ui.notifications.info).toHaveBeenCalledWith(
			localize('NIMBLE.chat.damageUndone'),
		);
	});

	it('undo reopens the Defends and the no-damage change that the apply closed, and keeps earlier ones', async () => {
		const actor = createTarget({ hp: 30 });
		globals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === TOKEN ? { name: 'Goblin', actor } : null,
		);
		const card = rememberUpdates(createCard([TOKEN], 5));
		const system = card.system as Record<string, unknown>;
		const EARLIER = 'Scene.scene.Token.earlier';
		system.damageAppliedTo = [EARLIER];
		system.damageApplied = false;
		system.resultChanges = [{ change: 'noDamage', targetTokenUuid: EARLIER }];

		await card.applyAllDamage();
		expect(system.damageAppliedTo).toEqual([EARLIER, TOKEN]);
		expect(system.damageApplied).toBe(true);

		await card.undoAppliedDamage();

		expect(system.damageAppliedTo).toEqual([EARLIER]);
		expect(system.damageApplied).toBe(false);
	});

	it('undo keeps a no-damage marker that was set before the apply', async () => {
		const actor = createTarget({ hp: 30 });
		globals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === TOKEN ? { name: 'Goblin', actor } : null,
		);
		const card = rememberUpdates(createCard([TOKEN], 5));
		const system = card.system as Record<string, unknown>;
		system.damageAppliedTo = [];
		system.damageApplied = true;

		await card.applyAllDamage();
		await card.undoAppliedDamage();

		expect(system.damageApplied).toBe(true);
	});

	it('two undo clicks at once restore HP once and do not touch a later apply', async () => {
		const actor = createTarget({ hp: 30 });
		globals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === TOKEN ? { name: 'Goblin', actor } : null,
		);
		const card = rememberUpdates(createCard([TOKEN], 5));
		await card.applyAllDamage();

		await Promise.all([card.undoAppliedDamage(), card.undoAppliedDamage()]);

		expect(actor.setCurrentHP).toHaveBeenCalledTimes(1);
		expect(actor.system.attributes.hp.value).toBe(30);
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.noDamageRecord'),
		);
	});

	it('records the temp HP the hit took, and undo gives it back', async () => {
		const actor = createTarget({ hp: 10, temp: 3 });
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const card = rememberUpdates(createCard([TOKEN], 5));

		await card.applyAllDamage();

		expect(card.appliedDamageFor(TOKEN)).toMatchObject({
			amount: 5,
			previousHp: 10,
			newHp: 8,
			previousTempHp: 3,
			newTempHp: 0,
		});

		await card.undoAppliedDamage();

		expect(actor.system.attributes.hp).toMatchObject({ value: 10, temp: 3 });
	});

	describe('when the damage ends a Form at 0 HP', () => {
		function actorTransformTarget(extraDamage: boolean) {
			const actor = Object.assign(createTarget({ hp: 6, temp: 0 }), {
				flags: { [SYSTEM_ID]: { beforeForm: { formId: 'form', hp: 25, tempHp: 4 } } },
			});
			const form = {
				id: 'form',
				active: true,
				system: {
					form: {
						creature: { uuid: 'Actor.worg', name: 'Worg' },
						numbers: { hp: 'form' },
						maxHp: 10,
						hp: { max: 'creature', formula: '', endAtZero: true, extraDamage },
					},
				},
			};
			(actor.effects as unknown[]).push(form);
			actor.applyDamage.mockImplementation(async (amount: number) => {
				const hp = actor.system.attributes.hp;
				const extra = Math.max(0, amount - hp.value);
				(actor.effects as unknown[]).splice((actor.effects as unknown[]).indexOf(form), 1);
				hp.value = 25 - (extraDamage ? extra : 0);
				hp.temp = 4;
			});
			return actor;
		}

		it.each([
			[false, 25],
			[true, 23],
		])(
			'undo gives back the HP the end of the Form gave (extra damage: %s)',
			async (extra, after) => {
				const actor = actorTransformTarget(extra);
				globals().fromUuidSync.mockReturnValue({ name: 'Wolf', actor });
				const card = rememberUpdates(createCard([TOKEN], 8));

				await card.applyAllDamage();
				expect(actor.system.attributes.hp.value).toBe(after);

				await card.undoAppliedDamage();

				expect(actor.system.attributes.hp).toMatchObject({ value: 25, temp: 4 });
			},
		);
	});

	it('undo restores the targets it can find, and names the ones whose token is gone', async () => {
		const actor = createTarget({ hp: 30 });
		const gone = createTarget({ hp: 30 });
		globals().fromUuidSync.mockImplementation((uuid: string) => {
			if (uuid === TOKEN) return { name: 'Goblin', actor };
			if (uuid === OTHER) return { name: 'Orc', actor: gone };
			return null;
		});
		const card = rememberUpdates(createCard([TOKEN, OTHER], 10));
		await card.applyAllDamage();
		globals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === TOKEN ? { name: 'Goblin', actor } : null,
		);

		await card.undoAppliedDamage();

		expect(actor.system.attributes.hp.value).toBe(30);
		expect(gone.setCurrentHP).not.toHaveBeenCalled();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.damageUndoMissingTargets', { names: 'Orc' }),
		);
		expect(card.isDamageApplied()).toBe(false);
	});

	it('undo does nothing for a player, and warns when there is no record', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ actor });
		const card = rememberUpdates(createCard());
		(card.system as { appliedDamage?: unknown }).appliedDamage = {
			targets: [
				{
					uuid: TOKEN,
					tokenName: 'Goblin',
					amount: 8,
					previousHp: 30,
					newHp: 22,
					previousTempHp: 0,
					newTempHp: 0,
				},
			],
			appliedAt: 1,
		};
		globals().game.user = { isGM: false, id: 'player-1' };

		await card.undoAppliedDamage();

		expect(actor.setCurrentHP).not.toHaveBeenCalled();
		expect(card.isDamageApplied()).toBe(true);

		globals().game.user = { isGM: true, id: 'gm-user' };
		delete (card.system as { appliedDamage?: unknown }).appliedDamage;
		await card.undoAppliedDamage();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.noDamageRecord'),
		);
	});

	it('lets an owning player ask the GM, and hides the action from anyone else', async () => {
		const actor = createTarget();
		actor.isOwner = true;
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const emit = vi.fn();
		globals().game.user = { isGM: false, id: 'player-1' };
		globals().game.socket = { emit };
		globals().game.users = { activeGM: { id: 'gm-user' } };
		const card = createCard();

		expect(card.mayApplyCardDamage()).toBe(true);
		await card.applyAllDamage();

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(emit).toHaveBeenCalledWith(`system.${SYSTEM_ID}`, {
			type: 'applyCardDamage',
			messageId: 'msg-applied',
			userId: 'player-1',
		});

		actor.isOwner = false;
		const stranger = createCard();
		await stranger.applyAllDamage();
		expect(emit).toHaveBeenCalledTimes(1);
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.cannotApplyDamage'),
		);
	});

	it('warns an owning player when no GM is connected', async () => {
		const actor = createTarget();
		actor.isOwner = true;
		globals().fromUuidSync.mockReturnValue({ actor });
		const emit = vi.fn();
		globals().game.user = { isGM: false, id: 'player-1' };
		globals().game.socket = { emit };
		globals().game.users = { activeGM: null, contents: [] } as TestGlobals['game']['users'];

		await createCard().applyAllDamage();

		expect(emit).not.toHaveBeenCalled();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.noGmToApplyDamage'),
		);
	});

	it('applies on the GM client for an owner, and refuses a spoofed GM and a stranger', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const player = { isGM: false, id: 'player-1' };
		const stranger = { isGM: false, id: 'stranger' };
		globals().game.users = {
			get: (id: string) => {
				if (id === 'gm-user') return globals().game.user;
				if (id === 'player-1') return player;
				if (id === 'stranger') return stranger;
				return null;
			},
		};
		actor.testUserPermission.mockImplementation((user: { id?: string }) => user.id === 'player-1');
		const card = rememberUpdates(createCard());

		expect(await card.applyAllDamageRequested({ userId: 'gm-user', viaSocket: true })).toBe(false);
		expect(actor.applyDamage).not.toHaveBeenCalled();

		globals().game.user = { isGM: false, id: 'player-1' };
		expect(await card.applyAllDamageRequested({ userId: 'player-1', viaSocket: false })).toBe(
			false,
		);
		expect(actor.applyDamage).not.toHaveBeenCalled();

		globals().game.user = { isGM: true, id: 'gm-user' };
		expect(await card.applyAllDamageRequested({ userId: 'stranger', viaSocket: true })).toBe(false);
		expect(actor.applyDamage).not.toHaveBeenCalled();

		expect(await card.applyAllDamageRequested({ userId: 'player-1', viaSocket: true })).toBe(true);
		expect(actor.applyDamage).toHaveBeenCalledWith(8);
		expect(card.appliedDamageFor(TOKEN)?.amount).toBe(8);
	});

	it('tells the player who asked when the card has no damage to apply', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const emit = vi.fn();
		globals().game.socket = { emit };
		globals().game.users = { get: (id: string) => ({ isGM: false, id }) };
		actor.testUserPermission.mockReturnValue(true);
		const card = rememberUpdates(createCard([TOKEN], 0));

		expect(await card.applyAllDamageRequested({ userId: 'player-1', viaSocket: true })).toBe(false);

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(emit).toHaveBeenCalledWith(
			`system.${SYSTEM_ID}`,
			expect.objectContaining({ userId: 'player-1', reasonKey: 'NIMBLE.chat.noDamageToApply' }),
		);
	});

	it('tells the second player who asked when two requests arrive together', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const emit = vi.fn();
		globals().game.socket = { emit };
		globals().game.users = { get: (id: string) => ({ isGM: false, id }) };
		actor.testUserPermission.mockReturnValue(true);
		const card = rememberUpdates(createCard([TOKEN], 5));

		const results = await Promise.all([
			card.applyAllDamageRequested({ userId: 'player-1', viaSocket: true }),
			card.applyAllDamageRequested({ userId: 'player-2', viaSocket: true }),
		]);

		expect(results).toEqual([true, false]);
		expect(actor.applyDamage).toHaveBeenCalledOnce();
		expect(emit).toHaveBeenCalledWith(
			`system.${SYSTEM_ID}`,
			expect.objectContaining({
				userId: 'player-2',
				reasonKey: 'NIMBLE.chat.damageAlreadyApplied',
			}),
		);
	});

	it('applies the damage the card shows once its targets are adopted, not the damage from before', async () => {
		const actor = createTarget({ hp: 30 });
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		globals().game.user = { isGM: true, id: 'gm-user', targets: new Set([{}]) } as never;
		const card = rememberUpdates(createCard([], 5));
		vi.spyOn(card, 'addTargetedTokensAsTargets').mockImplementation(async () => {
			const system = card.system as unknown as {
				targets: string[];
				activation: { effects: Array<{ roll: { total: number } }> };
			};
			system.targets = [TOKEN];
			system.activation.effects[0].roll.total = 9;
			return card as never;
		});

		await card.applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledWith(9);
	});

	it("a card with no stored targets is the GM's alone: a player cannot apply it at their own target", async () => {
		const own = createTarget();
		own.isOwner = true;
		own.testUserPermission.mockReturnValue(true);
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor: own });
		const emit = vi.fn();
		globals().game.socket = { emit };
		globals().game.users = { get: (id: string) => ({ isGM: false, id }) };
		(globals().game.user as { targets?: unknown }).targets = new Set([
			{ document: { uuid: TOKEN }, actor: own },
		]);
		const card = rememberUpdates(createCard([]));

		expect(await card.applyAllDamageRequested({ userId: 'player-1', viaSocket: true })).toBe(false);

		expect(own.applyDamage).not.toHaveBeenCalled();
		expect(card.update).not.toHaveBeenCalled();
		expect((card.system as unknown as { targets: string[] }).targets).toEqual([]);

		globals().game.user = { isGM: false, id: 'player-1' };
		expect(card.mayApplyCardDamage()).toBe(false);
	});

	it('does not record a single packet, so a save-gated apply stays repeatable', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const card = rememberUpdates(createCard());

		await card.applyDamage(8, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(8);
		expect(card.isDamageApplied()).toBe(false);
		expect(card.cardDamage.canApplyAll()).toBe(true);
		expect(card.update).not.toHaveBeenCalled();
	});
});

describe('on an Inline Use', () => {
	let fixture: InlineUseFixture;

	beforeEach(() => {
		vi.clearAllMocks();
		globals().fromUuidSync = vi.fn();
		globals().game.user = { isGM: true, id: 'gm-user' };
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	afterEach(() => fixture?.restore());

	function inlineDamageUse(targets: string[] = [TOKEN], total = 8) {
		fixture = inlineUseFixture({
			type: 'spell',
			system: {
				targets,
				isCritical: false,
				isMiss: false,
				activation: { effects: [damageNode('slash', 'slashing', total)] },
			},
		});
		return inlineUseOfClass<NimbleChatMessage>(fixture, NimbleChatMessage);
	}

	it('records the applied damage in the use on its host card, and undo takes it away', async () => {
		const actor = createTarget({ hp: 30 });
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const use = inlineDamageUse();

		await use.applyAllDamage();

		expect(actor.system.attributes.hp.value).toBe(22);
		expect(fixture.stored().system.appliedDamage.targets).toEqual([
			expect.objectContaining({ uuid: TOKEN, amount: 8, previousHp: 30, newHp: 22 }),
		]);
		expect(use.isDamageApplied()).toBe(true);

		await use.undoAppliedDamage();

		expect(actor.setCurrentHP).toHaveBeenCalledWith(30);
		expect(fixture.stored().system).not.toHaveProperty('appliedDamage');
		expect(use.isDamageApplied()).toBe(false);
	});

	it("applies a player's request on the GM to the use", async () => {
		const actor = createTarget({ hp: 30 });
		actor.isOwner = true;
		globals().fromUuidSync.mockReturnValue({ name: 'Goblin', actor });
		const emit = vi.fn();
		globals().game.user = { isGM: false, id: 'player-1' };
		globals().game.socket = { emit };
		globals().game.users = {
			activeGM: { id: 'gm-user' },
			get: (id: string) => (id === 'gm-user' ? { isGM: true, id } : null),
		};
		const use = inlineDamageUse();

		await use.applyAllDamage();
		const { messageId } = emit.mock.calls[0][1] as { messageId: string };
		globals().game.user = { isGM: true, id: 'gm-user' };
		await requestApplyCardDamage({ messageId });

		expect(messageId).toBe(use.id);
		expect(actor.applyDamage).toHaveBeenCalledWith(8);
		expect(fixture.stored().system.appliedDamage.targets[0]).toMatchObject({ amount: 8 });
	});
});
