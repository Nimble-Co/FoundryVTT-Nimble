import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID, systemHookName } from '#system';
import { NimbleChatMessage } from '../chatMessage.js';

/**
 * Coverage for applying a whole card at once: which of a target's defenses
 * resolve per damage packet and which resolve once for the attack, and that the
 * preview in the Targets row reports exactly what gets removed.
 */

type TestGlobals = {
	fromUuidSync: ReturnType<typeof vi.fn>;
	game: { user: { isGM: boolean } };
	Hooks: { call: ReturnType<typeof vi.fn>; callAll: ReturnType<typeof vi.fn> };
	ui: { notifications: { info: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> } };
};

function globals() {
	return globalThis as unknown as TestGlobals;
}

function createTarget(
	config: {
		hp?: number;
		damageReductions?: object[];
		damageResistances?: string[];
		bankedReduction?: number;
	} = {},
) {
	const hp = config.hp ?? 30;
	const actor = {
		name: 'Target',
		applyDamage: vi.fn().mockResolvedValue(undefined),
		system: {
			attributes: {
				armor: 'none',
				hp: { value: hp, temp: 0, max: hp },
				damageResistances: config.damageResistances ?? [],
				damageImmunities: [],
				damageVulnerabilities: [],
			},
			damageReductions: config.damageReductions ?? [],
		},
		effects: config.bankedReduction
			? [
					{
						id: 'banked-effect',
						disabled: false,
						flags: { [SYSTEM_ID]: { bankedDamageReduction: config.bankedReduction } },
					},
				]
			: [],
		deleteEmbeddedDocuments: vi.fn().mockResolvedValue(undefined),
		update: vi.fn().mockResolvedValue(undefined),
	};

	// applyDamage is the real HP write in production; here it just records the
	// new value so a kill can be detected the same way the card detects one.
	actor.applyDamage.mockImplementation(async (amount: number) => {
		actor.system.attributes.hp.value = Math.max(0, actor.system.attributes.hp.value - amount);
	});

	return actor;
}

function damagePacketNode(id: string, damageType: string, total: number) {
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

function createCard(
	packets: Array<{ damageType: string; total: number; damageMultiplier?: number }>,
	isCritical = false,
) {
	const card = new NimbleChatMessage({
		type: 'spell',
		system: {
			targets: ['Scene.scene.Token.token'],
			isCritical,
			isMiss: false,
			activation: {
				effects: packets.map((packet, index) => ({
					...damagePacketNode(`packet-${index}`, packet.damageType, packet.total),
					...(packet.damageMultiplier ? { damageMultiplier: packet.damageMultiplier } : {}),
				})),
			},
		},
	} as unknown as ChatMessage.CreateData);
	Object.assign(card, { update: vi.fn().mockResolvedValue(card) });
	return card;
}

/** A card whose damage posts unrolled, waiting on a later trigger. */
function deferredDamageCard() {
	const card = new NimbleChatMessage({
		type: 'spell',
		system: {
			targets: ['Scene.scene.Token.token'],
			isCritical: false,
			isMiss: false,
			activation: {
				effects: [
					{
						id: 'trap-damage',
						type: 'damage',
						damageType: 'necrotic',
						formula: '3d12',
						deferredRoll: true,
						canCrit: false,
						canMiss: false,
						parentNode: null,
						parentContext: null,
					},
				],
			},
		},
	} as unknown as ChatMessage.CreateData);
	Object.assign(card, { update: vi.fn().mockResolvedValue(card) });
	return card;
}

function deferredNodeOf(card: NimbleChatMessage) {
	const effects = (card.system as unknown as { activation: { effects: Array<{ id: string }> } })
		.activation.effects;
	return effects.find((effect) => effect.id === 'trap-damage') as { roll?: object };
}

/** A weapon hit plus a differently-typed bonus packet, as a typed spend posts. */
function slashingPlusRadiant(slashing = 7, radiant = 5) {
	return createCard([
		{ damageType: 'slashing', total: slashing },
		{ damageType: 'radiant', total: radiant },
	]);
}

describe('NimbleChatMessage.applyAllDamage', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	it('subtracts a flat reduction once for the attack, not once per packet', async () => {
		const actor = createTarget({ damageReductions: [{ value: 2, damageTypes: [] }] });
		globals().fromUuidSync.mockReturnValue({ actor });

		await slashingPlusRadiant().applyAllDamage();

		// 7 + 5 = 12, minus 2 once. Per packet it would have been (7-2) + (5-2) = 10.
		expect(actor.applyDamage).toHaveBeenCalledTimes(1);
		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('carries a reduction bigger than the first packet into the next one', async () => {
		const actor = createTarget({ damageReductions: [{ value: 6, damageTypes: [] }] });
		globals().fromUuidSync.mockReturnValue({ actor });

		await createCard([
			{ damageType: 'slashing', total: 4 },
			{ damageType: 'radiant', total: 5 },
		]).applyAllDamage();

		// 9 total minus 6. Clamping each packet at zero would have wasted 2 of it.
		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('halves only the packet whose type the target resists', async () => {
		const actor = createTarget({ damageResistances: ['radiant'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		await slashingPlusRadiant().applyAllDamage();

		// 7 slashing in full, 5 radiant halved (rounding up) to 3.
		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('spends the banked one-shot reduction once for the attack', async () => {
		const actor = createTarget({ bankedReduction: 4 });
		globals().fromUuidSync.mockReturnValue({ actor });

		await slashingPlusRadiant().applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledWith(8);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
	});

	it('carries the banked reduction into the next packet rather than wasting it', async () => {
		const actor = createTarget({ bankedReduction: 9 });
		globals().fromUuidSync.mockReturnValue({ actor });

		await createCard([
			{ damageType: 'slashing', total: 4 },
			{ damageType: 'radiant', total: 8 },
		]).applyAllDamage();

		// 12 total minus 9. Spending the whole bank on the first packet would
		// have left the 8 untouched.
		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('spends a type-scoped reduction only against damage of that type', async () => {
		const actor = createTarget({
			damageReductions: [{ value: 5, damageTypes: ['radiant'], label: 'Sun Ward' }],
		});
		globals().fromUuidSync.mockReturnValue({ actor });

		await createCard([
			{ damageType: 'slashing', total: 10 },
			{ damageType: 'radiant', total: 2 },
		]).applyAllDamage();

		// The ward absorbs the 2 radiant and nothing else; the slashing is whole.
		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	describe('a reduction only against crits', () => {
		const packets = [
			{ damageType: 'slashing', total: 7 },
			{ damageType: 'radiant', total: 5 },
		];

		it('halves every packet of a crit, and nothing of an attack that is not a crit', async () => {
			const actor = createTarget({
				damageReductions: [{ value: 0, damageTypes: [], mode: 'half', onlyCrits: true }],
			});
			globals().fromUuidSync.mockReturnValue({ actor });

			await createCard(packets, true).applyAllDamage();
			// 7 and 5, each halved (rounding up): 4 + 3.
			expect(actor.applyDamage).toHaveBeenLastCalledWith(7);

			await createCard(packets).applyAllDamage();
			expect(actor.applyDamage).toHaveBeenLastCalledWith(12);
		});

		it('subtracts a flat reduction only from a crit', async () => {
			const actor = createTarget({
				damageReductions: [{ value: 2, damageTypes: [], onlyCrits: true }],
			});
			globals().fromUuidSync.mockReturnValue({ actor });

			await createCard(packets, true).applyAllDamage();
			expect(actor.applyDamage).toHaveBeenLastCalledWith(10);

			await createCard(packets).applyAllDamage();
			expect(actor.applyDamage).toHaveBeenLastCalledWith(12);
		});
	});

	it('fires damageApplied once per target, not once per packet', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ actor });

		await slashingPlusRadiant().applyAllDamage();

		const damageAppliedCalls = globals().Hooks.callAll.mock.calls.filter(
			([hook]) => hook === systemHookName('damageApplied'),
		);
		expect(damageAppliedCalls).toHaveLength(1);
	});

	it('tells damageApplied that a discarded crit still triggers when-crit abilities', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ actor });
		const card = createCard([{ damageType: 'slashing', total: 7 }]);
		(card.system as unknown as { discardedCritTriggers: boolean }).discardedCritTriggers = true;
		const update = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(card, 'update', { value: update });

		await card.applyAllDamage();

		const payload = globals().Hooks.callAll.mock.calls.find(
			([hook]) => hook === systemHookName('damageApplied'),
		)?.[1];
		expect(payload).toMatchObject({
			isCritical: false,
			discardedCritTriggers: true,
			discardedCritTriggersFired: false,
		});
		expect(update).toHaveBeenCalledWith({ 'system.discardedCritTriggersFired': true });
	});

	it('tells damageApplied when the discarded crit triggers already fired, and writes no flag again', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ actor });
		const card = createCard([{ damageType: 'slashing', total: 7 }]);
		Object.assign(card.system as object, {
			discardedCritTriggers: true,
			discardedCritTriggersFired: true,
		});
		const update = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(card, 'update', { value: update });

		await card.applyAllDamage();

		const payload = globals().Hooks.callAll.mock.calls.find(
			([hook]) => hook === systemHookName('damageApplied'),
		)?.[1];
		expect(payload).toMatchObject({ discardedCritTriggersFired: true });
		expect(update).not.toHaveBeenCalledWith(
			expect.objectContaining({ 'system.discardedCritTriggersFired': true }),
		);
		expect(update.mock.calls[0]?.[0]).toEqual(
			expect.objectContaining({
				'system.appliedDamage': expect.objectContaining({
					targets: [expect.objectContaining({ uuid: 'Scene.scene.Token.token', amount: 7 })],
				}),
			}),
		);
	});

	it('reports a kill once when neither packet would drop the target alone', async () => {
		const actor = createTarget({ hp: 10 });
		globals().fromUuidSync.mockReturnValue({ actor });

		const card = slashingPlusRadiant();
		// The kill hook carries the attacker, which is resolved off the speaker.
		Object.defineProperty(card, 'actor', { get: () => ({ name: 'Attacker' }) });

		await card.applyAllDamage();

		const killCalls = globals().Hooks.call.mock.calls.filter(
			([hook]) => hook === 'nimbleKillApplied',
		);
		expect(killCalls).toHaveLength(1);
		expect(actor.system.attributes.hp.value).toBe(0);
	});

	it('removes exactly what the Targets row previewed', async () => {
		const actor = createTarget({
			damageReductions: [{ value: 2, damageTypes: [] }],
			damageResistances: ['radiant'],
			bankedReduction: 3,
		});
		globals().fromUuidSync.mockReturnValue({ actor });

		const card = slashingPlusRadiant();
		const previewed = card.cardDamage.breakdown('Scene.scene.Token.token');
		await card.applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledWith(previewed?.total);
	});

	it('leaves the target alone when the attack missed', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ actor });

		const card = slashingPlusRadiant();
		(card.system as unknown as { isMiss: boolean }).isMiss = true;

		await card.applyAllDamage();

		expect(actor.applyDamage).not.toHaveBeenCalled();
	});

	it('has nothing to apply until deferred damage is rolled, then applies it', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ actor });

		const card = deferredDamageCard();
		expect(card.cardDamage.canApplyAll()).toBe(false);

		await card.applyAllDamage();
		expect(actor.applyDamage).not.toHaveBeenCalled();

		// What the card's Roll Damage button writes back onto the node.
		deferredNodeOf(card).roll = {
			class: 'Roll',
			formula: '3d12',
			total: 21,
			evaluated: true,
			options: {},
			terms: [{ class: 'Die', number: 3, faces: 12, evaluated: true, results: [] }],
		};

		expect(card.cardDamage.canApplyAll()).toBe(true);
		await card.applyAllDamage();
		expect(actor.applyDamage).toHaveBeenCalledWith(21);
	});
});

describe('NimbleChatMessage.applyDamage — single packet through the shared path', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	it('still subtracts a flat reduction from the one packet it is given', async () => {
		const actor = createTarget({ damageReductions: [{ value: 2, damageTypes: [] }] });
		globals().fromUuidSync.mockReturnValue({ actor });

		await slashingPlusRadiant().applyDamage(7, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});
});

describe('a target with No Damage', () => {
	const COVERED = 'Scene.scene.Token.covered';
	const OTHER = 'Scene.scene.Token.other';

	function noDamageCard() {
		const card = slashingPlusRadiant();
		Object.assign(card.system, {
			targets: [COVERED, OTHER],
			resultChanges: [
				{
					id: 'no-damage',
					lineId: 'no-damage',
					change: 'noDamage',
					targetTokenUuid: COVERED,
					itemUuid: 'Item.res',
					label: 'Epic Resistance',
					retired: false,
				},
			],
		});
		Object.assign(card, { update: vi.fn().mockResolvedValue(undefined) });
		return card;
	}

	function world() {
		const covered = createTarget({ bankedReduction: 4 });
		const other = createTarget();
		globals().fromUuidSync = vi.fn((uuid: string) => {
			if (uuid === COVERED) return { name: 'Covered', actor: covered };
			if (uuid === OTHER) return { name: 'Other', actor: other };
			if (uuid === 'Item.res') return { name: 'Epic Resistance' };
			return null;
		});
		return { covered, other };
	}

	beforeEach(() => {
		vi.clearAllMocks();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	it('takes no damage from any packet, the bank stays, and the other target is hurt', async () => {
		const { covered, other } = world();

		await noDamageCard().applyAllDamage();

		expect(covered.applyDamage).not.toHaveBeenCalled();
		expect(covered.deleteEmbeddedDocuments).not.toHaveBeenCalled();
		expect(other.applyDamage).toHaveBeenCalledWith(12);
	});

	it('records that the damage is applied, so Remove stops', async () => {
		world();
		const card = noDamageCard();

		await card.applyAllDamage();

		expect(card.update).toHaveBeenCalledWith(
			expect.objectContaining({ 'system.damageApplied': true }),
		);
	});

	it('previews zero for that target only, and names the feature', () => {
		world();
		const card = noDamageCard();

		expect(card.cardDamage.breakdown(COVERED)?.total).toBe(0);
		expect(card.cardDamage.breakdown(OTHER)?.total).toBe(12);
		expect(card.noDamageSourceFor(COVERED)).toBe('Epic Resistance');
		expect(card.noDamageSourceFor(OTHER)).toBeNull();
	});

	it('hurts the target again when the change is gone', async () => {
		const { covered } = world();
		const card = noDamageCard();
		Object.assign(card.system, { resultChanges: [] });

		await card.applyAllDamage();

		expect(covered.applyDamage).toHaveBeenCalledWith(8);
	});
});

describe('NimbleChatMessage latched miss damage', () => {
	const CREATURE = 'Actor.creature';

	function missedCard(slashing = 7, radiant = 5) {
		const card = slashingPlusRadiant(slashing, radiant);
		(card.system as unknown as { isMiss: boolean }).isMiss = true;
		card.setFlag = vi.fn().mockResolvedValue(card);
		return card;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	it('deals what the button says after the defenses of the creature', async () => {
		const actor = createTarget({ damageReductions: [{ value: 2, damageTypes: [] }] });
		globals().fromUuidSync.mockReturnValue(actor);
		const card = missedCard();

		expect(card.cardDamage.latchedMiss(CREATURE)).toBe(10);
		await card.applyLatchedMissDamage(CREATURE);

		expect(actor.applyDamage).toHaveBeenCalledTimes(1);
		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('adds the packets of a two-node attack and applies them once', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue(actor);

		await missedCard().applyLatchedMissDamage(CREATURE);

		expect(actor.applyDamage).toHaveBeenCalledTimes(1);
		expect(actor.applyDamage).toHaveBeenCalledWith(12);
	});

	it('uses resistance of the creature', () => {
		globals().fromUuidSync.mockReturnValue(createTarget({ damageResistances: ['radiant'] }));

		// 7 + ceil(5 / 2) = 10.
		expect(missedCard().cardDamage.latchedMiss(CREATURE)).toBe(10);
	});

	it('uses up banked reduction', async () => {
		const actor = createTarget({ bankedReduction: 4 });
		globals().fromUuidSync.mockReturnValue(actor);
		const card = missedCard();

		expect(card.cardDamage.latchedMiss(CREATURE)).toBe(8);
		await card.applyLatchedMissDamage(CREATURE);

		expect(actor.applyDamage).toHaveBeenCalledWith(8);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
	});

	it('marks the card so the button goes away', async () => {
		globals().fromUuidSync.mockReturnValue(createTarget());
		const card = missedCard();

		await card.applyLatchedMissDamage(CREATURE);

		expect(card.setFlag).toHaveBeenCalledWith(SYSTEM_ID, 'latchedDamageApplied', true);
	});

	it('does nothing for a player', async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue(actor);
		globals().game.user.isGM = false;

		await missedCard().applyLatchedMissDamage(CREATURE);

		expect(actor.applyDamage).not.toHaveBeenCalled();
	});

	it('does not fire the damage hook or the attack triggers', async () => {
		globals().fromUuidSync.mockReturnValue(createTarget());

		await missedCard().applyLatchedMissDamage(CREATURE);

		expect(globals().Hooks.callAll).not.toHaveBeenCalled();
		expect(globals().Hooks.call).not.toHaveBeenCalled();
	});
});

describe('a damage node with a multiplier', () => {
	it('deals and previews the multiplied amount', async () => {
		const actor = createTarget();
		globals().fromUuidSync = vi.fn().mockReturnValue({ actor });
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
		const card = createCard([{ damageType: 'piercing', total: 6, damageMultiplier: 2 }]);

		expect(card.cardDamage.breakdown('Scene.scene.Token.token')?.total).toBe(12);
		await card.applyAllDamage();
		expect(actor.applyDamage).toHaveBeenCalledWith(12);
	});
});

describe('an area attack on a target with a maximize change', () => {
	function doomed(config: Parameters<typeof createTarget>[0] = {}) {
		const actor = createTarget(config);
		const effect = {
			id: 'doomed',
			name: 'Doomed',
			origin: null,
			disabled: false,
			system: {
				rules: [
					{
						id: 'doomed-rule',
						type: 'heldRoll',
						label: 'Doomed',
						heldKind: 'maximize',
						value: 1,
						whichRoll: 'attacksOnHolder',
						usedUp: true,
					},
				],
			},
			flags: {},
		};
		Object.assign(actor, { uuid: 'Actor.doomed', isOwner: true, effects: [effect] });
		return actor;
	}

	function areaCard(total: number) {
		const card = createCard([{ damageType: 'fire', total }]);
		Object.assign((card.system as unknown as { activation: object }).activation, {
			acquireTargetsFromTemplate: true,
			template: { shape: 'circle' },
		});
		return card;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
		vi.stubGlobal('Roll', {
			...(globalThis as unknown as { Roll: object }).Roll,
			fromData: () => ({ total: 9, dice: [{ faces: 20, results: [{ result: 9 }] }] }),
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('previews and deals the highest total to that target, and spends the change', async () => {
		const actor = doomed();
		globals().fromUuidSync = vi.fn((uuid: string) => {
			if (uuid.includes('ActiveEffect')) return null;
			return uuid === 'Actor.doomed' ? actor : { actor };
		});
		const card = areaCard(9);

		const previewed = card.cardDamage.breakdown('Scene.scene.Token.token')?.total;
		expect(previewed).toBe(20);
		await card.applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledWith(20);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', ['doomed']);
	});

	it('gives the same damage to every way in: Defend preview, breakdown, can-apply and apply', async () => {
		const actor = doomed();
		globals().fromUuidSync = vi.fn((uuid: string) => {
			if (uuid.includes('ActiveEffect')) return null;
			return uuid === 'Actor.doomed' ? actor : { actor };
		});
		const card = areaCard(9);

		expect(card.cardDamage.preview('Scene.scene.Token.token', 0)).toBe(20);
		expect(card.cardDamage.breakdown('Scene.scene.Token.token')?.total).toBe(20);
		expect(card.cardDamage.plan(card.cardDamage.packets()).applicableTargets).toMatchObject([
			{ adjustedDamage: 20 },
		]);
		expect(card.cardDamage.canApplyAll()).toBe(true);
		await card.applyAllDamage();
		expect(actor.applyDamage).toHaveBeenCalledWith(20);
	});

	it('can apply when only the maximized roll gets past the target reduction', () => {
		const actor = doomed({ damageReductions: [{ mode: 'flat', value: 10, damageTypes: [] }] });
		globals().fromUuidSync = vi.fn((uuid: string) => {
			if (uuid.includes('ActiveEffect')) return null;
			return uuid === 'Actor.doomed' ? actor : { actor };
		});
		const card = areaCard(9);

		expect(card.cardDamage.breakdown('Scene.scene.Token.token')?.total).toBe(10);
		expect(card.cardDamage.canApplyAll()).toBe(true);
	});

	it('leaves a single-target card to the roll, which already maximized it', async () => {
		const actor = doomed();
		globals().fromUuidSync = vi.fn((uuid: string) => (uuid === 'Actor.doomed' ? actor : { actor }));
		const card = createCard([{ damageType: 'fire', total: 9 }]);

		await card.applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledWith(9);
		expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});
});

describe('a vulnerability to the next fire damage', () => {
	function greased() {
		const actor = createTarget();
		const effect = {
			id: 'grease',
			name: 'Grease Trap',
			disabled: false,
			origin: null,
			system: {
				rules: [
					{
						id: 'grease-rule',
						type: 'heldRoll',
						heldKind: 'vulnerableOnce',
						value: 0,
						whichRoll: 'attacksOnHolder',
						usedUp: true,
						damageType: 'fire',
					},
				],
			},
			flags: {},
		};
		Object.assign(actor, { uuid: 'Actor.greased', isOwner: true, effects: [effect] });
		return actor;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	it('deals more, and is gone after the first fire damage', async () => {
		const actor = greased();
		globals().fromUuidSync = vi.fn((uuid: string) => {
			if (uuid.includes('ActiveEffect')) return null;
			return uuid === 'Actor.greased' ? actor : { actor };
		});

		const card = createCard([{ damageType: 'fire', total: 5 }]);
		const previewed = card.cardDamage.breakdown('Scene.scene.Token.token');
		expect(previewed?.total).toBeGreaterThan(5);
		await card.applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledWith(previewed?.total);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', ['grease']);
	});

	it('puts the ended line of a used-up vulnerability on the damage card', async () => {
		const actor = greased();
		const effect = Object.assign(actor.effects[0], {
			uuid: 'Actor.greased.ActiveEffect.grease',
			img: 'grease.svg',
			parent: actor,
			toObject: () => ({ _id: 'grease', name: 'Grease Trap' }),
		});
		globals().fromUuidSync = vi.fn((uuid: string) => {
			if (uuid === effect.uuid) return effect;
			return uuid === 'Actor.greased' ? actor : { actor };
		});
		const user = globals().game.user as { isActiveGM?: boolean };
		const wasActiveGM = user.isActiveGM;
		user.isActiveGM = true;
		const card = createCard([{ damageType: 'fire', total: 5 }]);
		const update = vi.fn(async (_changes: Record<string, unknown>) => card);
		Object.assign(card, { id: 'fire-card', update });

		try {
			await card.applyAllDamage();
		} finally {
			user.isActiveGM = wasActiveGM;
		}

		const events = update.mock.calls
			.map(([changes]) => changes[`flags.${SYSTEM_ID}.events`])
			.find(Boolean) as Array<{ kind: string }> | undefined;
		expect(events).toEqual([expect.objectContaining({ kind: 'effectEnded' })]);
	});

	it('stays through other damage', async () => {
		const actor = greased();
		globals().fromUuidSync = vi.fn((uuid: string) =>
			uuid === 'Actor.greased' ? actor : { actor },
		);

		await createCard([{ damageType: 'cold', total: 5 }]).applyAllDamage();

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
		expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});
});

describe('a damage node with a multiplier on an armored target', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	async function dealt(armor: string, packet: { total: number; damageMultiplier?: number }) {
		const actor = createTarget();
		actor.system.attributes.armor = armor;
		globals().fromUuidSync = vi.fn().mockReturnValue({ actor });
		await createCard([{ damageType: 'piercing', ...packet }]).applyAllDamage();
		return actor.applyDamage.mock.calls[0]?.[0];
	}

	it('doubles what heavy armor lets through', async () => {
		expect(await dealt('heavy', { total: 6 })).toBe(3);
		expect(await dealt('heavy', { total: 6, damageMultiplier: 2 })).toBe(6);
	});

	it('doubles what medium armor lets through', async () => {
		expect(await dealt('medium', { total: 6, damageMultiplier: 2 })).toBe(12);
	});
});

describe('an attack from an unlinked token', () => {
	type SpeakerGlobals = { game: { scenes?: unknown; actors?: unknown } };
	const world = { name: 'Goblin', uuid: 'Actor.goblin', rules: [], items: new Map() };
	const onToken = {
		name: 'Goblin (hurt)',
		uuid: 'Scene.scene.Token.gob.Actor.goblin',
		rules: [] as unknown[],
		items: new Map(),
	};
	let saved: { scenes?: unknown; actors?: unknown };

	function fromToken(card: NimbleChatMessage) {
		Object.assign(card, { speaker: { scene: 'scene', token: 'gob', actor: 'goblin' } });
		return card;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		const game = (globalThis as unknown as SpeakerGlobals).game;
		saved = { scenes: game.scenes, actors: game.actors };
		game.scenes = new Map([['scene', { tokens: new Map([['gob', { actor: onToken }]]) }]]);
		game.actors = new Map([['goblin', world]]);
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
		globals().fromUuidSync = vi.fn();
		onToken.rules = [];
	});

	afterEach(() => {
		Object.assign((globalThis as unknown as SpeakerGlobals).game, saved);
	});

	it("names the token's actor as the attacker when the damage lands", async () => {
		const actor = createTarget();
		globals().fromUuidSync.mockReturnValue({ actor });
		const card = fromToken(createCard([{ damageType: 'slashing', total: 5 }]));

		await card.applyAllDamage();

		const landed = globals().Hooks.callAll.mock.calls.find(
			([hook]) => hook === systemHookName('damageApplied'),
		);
		expect(landed?.[1]).toEqual(expect.objectContaining({ sourceActor: onToken }));
	});

	it("reads the card lines that the token's actor rules add", () => {
		const line = { id: 'note', type: 'note', text: 'Hurt', parentNode: null, parentContext: null };
		onToken.rules = [{ getActivationCardNodes: () => [line] }];
		const card = fromToken(createCard([{ damageType: 'slashing', total: 5 }]));

		expect(card.effectNodes.flat()).toContainEqual(line);
	});
});

describe('a card whose dice are divided among its targets', () => {
	const GOBLIN = 'Scene.scene.Token.goblin';
	const ORC = 'Scene.scene.Token.orc';

	function creature(name: string, armor = 'none') {
		const actor = {
			name,
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor,
					hp: { value: 30, temp: 0, max: 30 },
					damageResistances: [],
					damageImmunities: [],
					damageVulnerabilities: [],
				},
				damageReductions: [],
			},
			effects: [],
		};
		return actor;
	}

	function diceRoll(faces: number[], extra = 0, isCritical?: boolean) {
		const dice = faces.reduce((sum, face) => sum + face, 0);
		return {
			class: 'Roll',
			formula: `${faces.length}d12${extra ? ` + ${extra}` : ''}`,
			total: dice + extra,
			...(isCritical === undefined ? {} : { isCritical }),
			evaluated: true,
			options: {},
			terms: [
				{
					class: 'Die',
					faces: 12,
					number: faces.length,
					results: faces.map((result) => ({ result, active: true })),
				},
				...(extra
					? [
							{ class: 'OperatorTerm', operator: '+' },
							{ class: 'NumericTerm', number: extra, options: {} },
						]
					: []),
			],
		};
	}

	function node(id: string, forTarget: string, roll: object, more: object = {}) {
		return {
			id,
			type: 'damage',
			damageType: 'slashing',
			formula: 'x',
			forTarget,
			parentNode: null,
			parentContext: null,
			roll,
			...more,
			on: {
				hit: [
					{
						id: `${id}Full`,
						type: 'damageOutcome',
						outcome: 'fullDamage',
						parentNode: id,
						parentContext: 'hit',
					},
				],
			},
		};
	}

	/** Goblin takes 2d12 (5, 7) + 3; Orc takes 1d12 (4). */
	function dividedCard(isCritical = false) {
		const card = new NimbleChatMessage({
			type: 'feature',
			system: {
				targets: [GOBLIN, ORC],
				isCritical,
				isMiss: false,
				activation: {
					effects: [
						node('slash', GOBLIN, diceRoll([5, 7], 3, isCritical)),
						node('slash-share1', ORC, diceRoll([4]), { sharesAttackRoll: true }),
					],
				},
			},
		} as unknown as ChatMessage.CreateData);
		Object.assign(card, { update: vi.fn().mockResolvedValue(card) });
		return card;
	}

	function world(orcArmor = 'none') {
		const goblin = creature('Goblin');
		const orc = creature('Orc', orcArmor);
		globals().fromUuidSync = vi.fn((uuid: string) => {
			if (uuid === GOBLIN) return { actor: goblin, name: 'Goblin' };
			if (uuid === ORC) return { actor: orc, name: 'Orc' };
			return null;
		});
		return { goblin, orc };
	}

	beforeEach(() => {
		vi.clearAllMocks();
		globals().game.user.isGM = true;
		globals().Hooks = { call: vi.fn(), callAll: vi.fn() };
	});

	it('shows each target only its own damage', () => {
		world();
		const card = dividedCard();

		expect(card.cardDamage.breakdown(GOBLIN)?.total).toBe(15);
		expect(card.cardDamage.breakdown(ORC)?.total).toBe(4);
	});

	it('gives each target its own damage', async () => {
		const { goblin, orc } = world();

		await dividedCard().applyAllDamage();

		expect(goblin.applyDamage).toHaveBeenCalledWith(15);
		expect(orc.applyDamage).toHaveBeenCalledWith(4);
	});

	it("puts each target's dice through its own armor", () => {
		world('heavy');

		expect(dividedCard().cardDamage.breakdown(ORC)?.total).toBe(2);
	});

	it('is a crit for every target when the attack crits, so armor does not stop it', () => {
		world('heavy');

		expect(dividedCard(true).cardDamage.breakdown(ORC)?.total).toBe(4);
	});
});
