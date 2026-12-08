import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	FIRST_ATTACK_HALVE_FLAG,
	HALVE_FIRST_ATTACK_PATH,
} from '#utils/damage/firstAttackHalve.js';
import { monsterArmorActorTransform } from '../../../tests/fixtures/actorTransformation.js';
import { type InlineUseFixture, inlineUseFixture } from '../../../tests/fixtures/inlineUse.js';
import { inlineUseOfClass } from '../../../tests/fixtures/nimbleInlineUse.js';
import { ApplyConditionRule } from '../../models/rules/applyCondition.js';
import {
	claimInterposeOnCard,
	releaseInterposeClaim,
} from '../../utils/incomingReactions/interposeClaims.js';
import localize from '../../utils/localize.js';
import { NimbleChatMessage } from '../chatMessage.js';

type TestGlobals = {
	fromUuidSync: ReturnType<typeof vi.fn>;
	game: {
		user: {
			isGM: boolean;
		};
	};
	ui: {
		notifications: {
			info: ReturnType<typeof vi.fn>;
			warn: ReturnType<typeof vi.fn>;
		};
	};
};

function globals() {
	return globalThis as unknown as TestGlobals;
}

function createActivationMessage(targets: string[] = ['Scene.scene.Token.token']) {
	return new NimbleChatMessage({
		type: 'spell',
		system: {
			targets,
			isCritical: false,
			isMiss: false,
			activation: {
				effects: [],
			},
		},
	} as unknown as ChatMessage.CreateData);
}

function createSerializedDamageRoll(params: {
	diceResults: number[];
	flatBonus?: number;
	isCritical?: boolean;
	excludedPrimaryDieValue?: number;
}) {
	const flatBonus = params.flatBonus ?? 0;
	const diceTotal = params.diceResults.reduce((sum, result) => sum + result, 0);
	const total = diceTotal + flatBonus;

	const terms: Record<string, unknown>[] = [
		{
			number: params.diceResults.length || 1,
			faces: 6,
			results: params.diceResults.map((result) => ({
				result,
				active: true,
				discarded: false,
			})),
		},
	];

	if (flatBonus !== 0) {
		terms.push({ operator: flatBonus < 0 ? '-' : '+' });
		terms.push({ number: Math.abs(flatBonus) });
	}

	const flatBonusFormulaSegment =
		flatBonus === 0 ? '' : ` ${flatBonus < 0 ? '-' : '+'} ${Math.abs(flatBonus)}`;

	return {
		class: 'DamageRoll',
		formula: `${params.diceResults.length || 1}d6${flatBonusFormulaSegment}`,
		total,
		isCritical: params.isCritical ?? false,
		excludedPrimaryDieValue: params.excludedPrimaryDieValue ?? 0,
		terms,
	};
}

describe('NimbleChatMessage.applyHealing', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
	});

	it('applies healing to target actor', async () => {
		const actor = {
			applyHealing: vi.fn().mockResolvedValue(undefined),
			system: { attributes: { hp: { value: 5, temp: 0, max: 10 } } },
		};

		globals().fromUuidSync.mockReturnValue({ actor, name: 'Test Token' });

		const message = createActivationMessage();
		await message.applyHealing(5, 'healing');

		expect(actor.applyHealing).toHaveBeenCalledWith(5, 'healing', { quiet: true });
	});

	it('applies temporary healing correctly', async () => {
		const actor = {
			applyHealing: vi.fn().mockResolvedValue(undefined),
			system: { attributes: { hp: { value: 10, temp: 0, max: 10 } } },
		};

		globals().fromUuidSync.mockReturnValue({ actor, name: 'Test Token' });

		const message = createActivationMessage();
		await message.applyHealing(10, 'temporaryHealing');

		expect(actor.applyHealing).toHaveBeenCalledWith(10, 'temporaryHealing', { quiet: true });
	});

	it('warns when there are no targets', async () => {
		const message = createActivationMessage([]);
		await message.applyHealing(5, 'healing');

		expect(globals().fromUuidSync).not.toHaveBeenCalled();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith('No targets selected');
	});

	it('skips targets when the uuid does not resolve to an actor', async () => {
		globals().fromUuidSync.mockReturnValue(null);

		const message = createActivationMessage();
		await message.applyHealing(5, 'healing');

		expect(globals().fromUuidSync).toHaveBeenCalled();
	});

	it('does not apply healing when value is zero or negative', async () => {
		const actor = {
			applyHealing: vi.fn().mockResolvedValue(undefined),
			system: { attributes: { hp: { value: 5, temp: 0, max: 10 } } },
		};

		globals().fromUuidSync.mockReturnValue({ actor, name: 'Test Token' });

		const message = createActivationMessage();
		await message.applyHealing(0, 'healing');

		expect(actor.applyHealing).not.toHaveBeenCalled();
	});

	it('tracks healing applied state when effectId is provided', async () => {
		const actor = {
			applyHealing: vi.fn().mockResolvedValue(undefined),
			system: { attributes: { hp: { value: 5, temp: 0, max: 10 } } },
		};

		globals().fromUuidSync.mockReturnValue({ actor, name: 'Test Token' });

		const message = createActivationMessage();
		message.update = vi.fn().mockResolvedValue(undefined);

		await message.applyHealing(5, 'healing', 'effect-123');

		expect(message.update).toHaveBeenCalled();
	});

	it('prevents double application when effectId is already applied', async () => {
		const actor = {
			applyHealing: vi.fn().mockResolvedValue(undefined),
			system: { attributes: { hp: { value: 5, temp: 0, max: 10 } } },
		};

		globals().fromUuidSync.mockReturnValue({ actor, name: 'Test Token' });

		const message = new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: { effects: [] },
				appliedHealing: {
					'effect-123': {
						effectId: 'effect-123',
						healingType: 'healing',
						amount: 5,
						targets: [],
						appliedAt: Date.now(),
					},
				},
			},
		} as unknown as ChatMessage.CreateData);

		await message.applyHealing(5, 'healing', 'effect-123');

		expect(actor.applyHealing).not.toHaveBeenCalled();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			'Healing has already been applied',
		);
	});
});

describe('NimbleChatMessage.isHealingApplied', () => {
	it('returns true when healing has been applied for effectId', () => {
		const message = new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: [],
				isCritical: false,
				isMiss: false,
				activation: { effects: [] },
				appliedHealing: {
					'effect-123': {
						effectId: 'effect-123',
						healingType: 'healing',
						amount: 5,
						targets: [],
						appliedAt: Date.now(),
					},
				},
			},
		} as unknown as ChatMessage.CreateData);

		expect(message.isHealingApplied('effect-123')).toBe(true);
	});

	it('returns false when healing has not been applied for effectId', () => {
		const message = createActivationMessage();
		expect(message.isHealingApplied('effect-123')).toBe(false);
	});
});

describe('NimbleChatMessage.undoHealing', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
	});

	it('reverts HP and removes healing record', async () => {
		const actor = {
			setCurrentHP: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const message = new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: { effects: [] },
				appliedHealing: {
					'effect-123': {
						effectId: 'effect-123',
						healingType: 'healing',
						amount: 5,
						targets: [
							{
								uuid: 'Scene.scene.Token.token',
								tokenName: 'Test Token',
								previousHp: 5,
								previousTempHp: 0,
								newHp: 10,
								newTempHp: 0,
							},
						],
						appliedAt: Date.now(),
					},
				},
			},
		} as unknown as ChatMessage.CreateData);

		message.update = vi.fn().mockResolvedValue(undefined);

		await message.undoHealing('effect-123');

		expect(actor.setCurrentHP).toHaveBeenCalledWith(5);
		expect(message.update).toHaveBeenCalled();
		expect(globals().ui.notifications.info).toHaveBeenCalledWith('Healing has been undone');
	});

	it('uses actor hp setter methods when undoing healing', async () => {
		const actor = {
			setCurrentHP: vi.fn().mockResolvedValue(undefined),
			setTempHP: vi.fn().mockResolvedValue(undefined),
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const message = new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: { effects: [] },
				appliedHealing: {
					'effect-123': {
						effectId: 'effect-123',
						healingType: 'healing',
						amount: 5,
						targets: [
							{
								uuid: 'Scene.scene.Token.token',
								tokenName: 'Test Token',
								previousHp: 5,
								previousTempHp: 0,
								newHp: 10,
								newTempHp: 0,
							},
						],
						appliedAt: Date.now(),
					},
				},
			},
		} as unknown as ChatMessage.CreateData);

		message.update = vi.fn().mockResolvedValue(undefined);

		await message.undoHealing('effect-123');

		expect(actor.setCurrentHP).toHaveBeenCalledWith(5);
		expect(actor.update).not.toHaveBeenCalled();
	});

	it('warns when no healing record found', async () => {
		const message = createActivationMessage();

		await message.undoHealing('nonexistent-effect');

		expect(globals().ui.notifications.warn).toHaveBeenCalledWith('No healing record found to undo');
	});
});

describe('healing on an Inline Use', () => {
	let fixture: InlineUseFixture;

	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
	});

	afterEach(() => fixture?.restore());

	it('records the healing in the use on its host card, and undo takes it away', async () => {
		const hp = { value: 5, temp: 0, max: 10 };
		const actor = {
			applyHealing: vi.fn(async (amount: number) => {
				hp.value += amount;
			}),
			setCurrentHP: vi.fn().mockResolvedValue(undefined),
			system: { attributes: { hp } },
		};
		globals().fromUuidSync.mockReturnValue({ actor, name: 'Test Token' });
		fixture = inlineUseFixture({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: { effects: [] },
			},
		});
		const use = inlineUseOfClass<NimbleChatMessage>(fixture, NimbleChatMessage);

		await use.applyHealing(5, 'healing', 'effect-123');

		expect(fixture.stored().system.appliedHealing['effect-123'].targets).toEqual([
			expect.objectContaining({ uuid: 'Scene.scene.Token.token', previousHp: 5, newHp: 10 }),
		]);
		expect(use.isHealingApplied('effect-123')).toBe(true);

		await use.undoHealing('effect-123');

		expect(actor.setCurrentHP).toHaveBeenCalledWith(5);
		expect(fixture.stored().system.appliedHealing).not.toHaveProperty('effect-123');
		expect(use.isHealingApplied('effect-123')).toBe(false);
	});
});

describe('NimbleChatMessage.applyDamage', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
	});

	it('applies damage to target actor and consumes temporary hit points first', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			effects: [],
			system: {
				attributes: {
					hp: {
						value: 10,
						temp: 3,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(5, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('delegates damage application to actor.applyDamage when available', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			effects: [],
			system: {
				attributes: {
					hp: {
						value: 10,
						temp: 2,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(4, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(4);
		expect(actor.update).not.toHaveBeenCalled();
	});

	it('does not apply damage when outcome is noDamage', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					hp: {
						value: 10,
						temp: 2,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(4, { outcome: 'noDamage' });

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(globals().ui.notifications.info).toHaveBeenCalledWith('No damage to apply.');
	});

	it('shows no-damage feedback when total damage is 0 or negative', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					hp: {
						value: 10,
						temp: 2,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(0, { outcome: 'fullDamage' });
		await message.applyDamage(-4, { outcome: 'fullDamage' });

		expect(globals().fromUuidSync).not.toHaveBeenCalled();
		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(globals().ui.notifications.info).toHaveBeenCalledWith('No damage to apply.');
	});

	it('warns when there are no targets', async () => {
		const message = createActivationMessage([]);
		await message.applyDamage(4, { outcome: 'fullDamage' });

		expect(globals().fromUuidSync).not.toHaveBeenCalled();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith('No targets selected');
	});

	it('does not apply damage when the current user is not a GM', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					hp: {
						value: 10,
						temp: 2,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().game.user.isGM = false;
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(4, { outcome: 'fullDamage' });

		expect(actor.applyDamage).not.toHaveBeenCalled();
	});

	it('applies medium armor by using dice-only damage on non-critical hits', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'medium',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [6],
			flatBonus: 2,
			isCritical: false,
		});

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(6);
	});

	it.each([
		['none', 8],
		['medium', 6],
		['heavy', 3],
	] as const)(
		'lowers damage to a hero whose Form gives %s monster armor, as for a monster',
		async (armor, taken) => {
			const actor = {
				applyDamage: vi.fn().mockResolvedValue(undefined),
				effects: [monsterArmorActorTransform(armor)],
				system: {
					attributes: {
						armor: { value: 0, components: [] },
						hp: { value: 10, temp: 0, max: 10 },
					},
				},
				update: vi.fn().mockResolvedValue(undefined),
			};
			globals().fromUuidSync.mockReturnValue({ actor });
			const roll = createSerializedDamageRoll({
				diceResults: [6],
				flatBonus: 2,
				isCritical: false,
			});

			await createActivationMessage().applyDamage(8, { outcome: 'fullDamage', roll });

			expect(actor.applyDamage).toHaveBeenCalledWith(taken);
		},
	);

	it("never lowers damage with a hero's own armor, also when its Form keeps it", async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			effects: [monsterArmorActorTransform('heavy', { kept: true })],
			system: {
				attributes: {
					armor: { value: 5, components: [] },
					hp: { value: 10, temp: 0, max: 10 },
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};
		globals().fromUuidSync.mockReturnValue({ actor });
		const roll = createSerializedDamageRoll({ diceResults: [6], flatBonus: 2, isCritical: false });

		await createActivationMessage().applyDamage(8, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(8);
	});

	it('applies medium armor with halfDamage outcome using halved dice-only damage', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'medium',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [5],
			flatBonus: 5,
			isCritical: false,
		});

		const message = createActivationMessage();
		await message.applyDamage(5, { outcome: 'halfDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('applies negative modifiers after medium armor dice-only calculation', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'medium',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [4],
			flatBonus: -1,
			isCritical: false,
		});

		const message = createActivationMessage();
		await message.applyDamage(3, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('applies all negative modifiers and ignores positive modifiers for medium armor', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'medium',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = {
			class: 'DamageRoll',
			formula: '1d6 + 2 - 1 - 2',
			total: 5,
			isCritical: false,
			excludedPrimaryDieValue: 0,
			terms: [
				{
					number: 1,
					faces: 6,
					results: [{ result: 6, active: true, discarded: false }],
				},
				{ operator: '+' },
				{ number: 2 },
				{ operator: '-' },
				{ number: 1 },
				{ operator: '-' },
				{ number: 2 },
			],
		};

		const message = createActivationMessage();
		await message.applyDamage(5, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('counts banked dice-pool bonuses (Fury Dice) as dice, not modifiers, for medium armor', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'medium',
					hp: {
						value: 50,
						temp: 0,
						max: 50,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		// Battleaxe hit: 1d10 (rolled 5) + 5 + 10[Fury Dice] + 4[Fury Dice] + 18 = 42.
		// Medium armor keeps the dice (d10 5 + Fury 10 + Fury 4 = 19) and drops the
		// flat +5 / +18 modifiers.
		const roll = {
			class: 'DamageRoll',
			formula: '1d10 + 5 + 10 + 4 + 18',
			total: 42,
			isCritical: false,
			excludedPrimaryDieValue: 0,
			terms: [
				{ number: 1, faces: 10, results: [{ result: 5, active: true, discarded: false }] },
				{ operator: '+' },
				{ number: 5 },
				{ operator: '+' },
				{ number: 10, options: { flavor: 'Fury Dice' } },
				{ operator: '+' },
				{ number: 4, options: { flavor: 'Fury Dice' } },
				{ operator: '+' },
				{ number: 18 },
			],
		};

		const message = createActivationMessage();
		await message.applyDamage(42, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(19);
	});

	it('counts a die times a number as that many times the die, for medium armor', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: { attributes: { armor: 'medium', hp: { value: 50, temp: 0, max: 50 } } },
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		// 1d8 (rolled 4) + 3 + 1d8 (rolled 5) * 2[Lunging Strike] = 17. Medium armor keeps the
		// dice: 4 + 5 * 2 = 14.
		const roll = {
			class: 'DamageRoll',
			formula: '1d8 + 3 + 1d8 * 2',
			total: 17,
			isCritical: false,
			excludedPrimaryDieValue: 0,
			terms: [
				{ number: 1, faces: 8, results: [{ result: 4, active: true, discarded: false }] },
				{ operator: '+' },
				{ number: 3 },
				{ operator: '+' },
				{ number: 1, faces: 8, results: [{ result: 5, active: true, discarded: false }] },
				{ operator: '*' },
				{ number: 2, options: { flavor: 'Lunging Strike' } },
			],
		};

		const message = createActivationMessage();
		await message.applyDamage(17, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(14);
	});

	it('halves banked dice-pool bonuses (Fury Dice) with the dice for heavy armor', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 50,
						temp: 0,
						max: 50,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		// Same Battleaxe hit against a heavy-armor target: dice total 19 is halved
		// (Math.ceil(19 * 0.5) = 10); the flat +5 / +18 modifiers are ignored.
		const roll = {
			class: 'DamageRoll',
			formula: '1d10 + 5 + 10 + 4 + 18',
			total: 42,
			isCritical: false,
			excludedPrimaryDieValue: 0,
			terms: [
				{ number: 1, faces: 10, results: [{ result: 5, active: true, discarded: false }] },
				{ operator: '+' },
				{ number: 5 },
				{ operator: '+' },
				{ number: 10, options: { flavor: 'Fury Dice' } },
				{ operator: '+' },
				{ number: 4, options: { flavor: 'Fury Dice' } },
				{ operator: '+' },
				{ number: 18 },
			],
		};

		const message = createActivationMessage();
		await message.applyDamage(42, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('counts other banked dice pools (e.g. Oathsworn Judgment Dice) as dice for armor', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'medium',
					hp: {
						value: 50,
						temp: 0,
						max: 50,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		// Manually-spent Judgment Dice arrive on the roll the same way Fury Dice do
		// (flavored numeric terms). 1d8 (6) + 3[Judgment Dice] + 5[Judgment Dice] + 4
		// against medium armor keeps the dice (6 + 3 + 5 = 14), drops the flat +4.
		const roll = {
			class: 'DamageRoll',
			formula: '1d8 + 3 + 5 + 4',
			total: 18,
			isCritical: false,
			excludedPrimaryDieValue: 0,
			terms: [
				{ number: 1, faces: 8, results: [{ result: 6, active: true, discarded: false }] },
				{ operator: '+' },
				{ number: 3, options: { flavor: 'Judgment Dice' } },
				{ operator: '+' },
				{ number: 5, options: { flavor: 'Judgment Dice' } },
				{ operator: '+' },
				{ number: 4 },
			],
		};

		const message = createActivationMessage();
		await message.applyDamage(18, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(14);
	});

	it('applies heavy armor by halving dice-only damage and rounding up on non-critical hits', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [5],
			flatBonus: 5,
			isCritical: false,
		});

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('includes situational dice modifiers (e.g. +2d8) in heavy armor dice-only reduction', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = {
			class: 'DamageRoll',
			formula: '1d6 + 2d8 + 3',
			total: 17,
			isCritical: false,
			excludedPrimaryDieValue: 0,
			terms: [
				{
					number: 1,
					faces: 6,
					results: [{ result: 4, active: true, discarded: false }],
				},
				{ operator: '+' },
				{
					number: 2,
					faces: 8,
					results: [
						{ result: 5, active: true, discarded: false },
						{ result: 5, active: true, discarded: false },
					],
				},
				{ operator: '+' },
				{ number: 3 },
			],
		};

		const message = createActivationMessage();
		await message.applyDamage(17, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(7);
	});

	it('applies negative modifiers after heavy armor reduction', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [4],
			flatBonus: -1,
			isCritical: false,
		});

		const message = createActivationMessage();
		await message.applyDamage(3, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(1);
	});

	it('applies heavy armor fallback reduction when no roll metadata is provided', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('shows no-damage feedback when all targets are reduced to 0 damage by armor', async () => {
		const ironGuard = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};
		const stoneSentinel = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockImplementation((uuid: string) => {
			if (uuid === 'Scene.scene.Token.alpha') return { actor: ironGuard, name: 'Iron Guard' };
			if (uuid === 'Scene.scene.Token.beta')
				return { actor: stoneSentinel, name: 'Stone Sentinel' };
			return null;
		});

		const roll = createSerializedDamageRoll({
			diceResults: [2],
			flatBonus: -1,
			isCritical: false,
		});

		const message = createActivationMessage(['Scene.scene.Token.alpha', 'Scene.scene.Token.beta']);
		await message.applyDamage(1, { outcome: 'fullDamage', roll });

		expect(ironGuard.applyDamage).not.toHaveBeenCalled();
		expect(stoneSentinel.applyDamage).not.toHaveBeenCalled();
		expect(globals().ui.notifications.info).toHaveBeenCalledWith('No damage to apply.');
	});

	it('notifies the GM when a target is skipped because adjusted damage is 0', async () => {
		const ironGuard = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};
		const scout = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'medium',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockImplementation((uuid: string) => {
			if (uuid === 'Scene.scene.Token.alpha') return { actor: ironGuard, name: 'Iron Guard' };
			if (uuid === 'Scene.scene.Token.beta') return { actor: scout, name: 'Scout' };
			return null;
		});

		const roll = createSerializedDamageRoll({
			diceResults: [2],
			flatBonus: -1,
			isCritical: false,
		});

		const message = createActivationMessage(['Scene.scene.Token.alpha', 'Scene.scene.Token.beta']);
		await message.applyDamage(1, { outcome: 'fullDamage', roll });

		expect(ironGuard.applyDamage).not.toHaveBeenCalled();
		expect(scout.applyDamage).toHaveBeenCalledWith(1);
		expect(globals().ui.notifications.info).toHaveBeenCalledWith(
			'Ignored Iron Guard because the result is 0.',
		);
	});

	it('stacks heavy armor reduction with halfDamage outcome', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [5],
			flatBonus: 5,
			isCritical: false,
		});

		const message = createActivationMessage();
		await message.applyDamage(5, { outcome: 'halfDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(2);
	});

	it('applies full damage to armored targets on critical hits', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [5],
			flatBonus: 5,
			isCritical: true,
		});

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('applies halfDamage to critical hits but still ignores armor reduction', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [5],
			flatBonus: 5,
			isCritical: true,
		});

		const message = createActivationMessage();
		await message.applyDamage(5, { outcome: 'halfDamage', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('bypasses armor rules when ignoreArmor is enabled', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 10,
						temp: 0,
						max: 10,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({
			diceResults: [5],
			flatBonus: 5,
			isCritical: false,
		});

		const message = createActivationMessage();
		await message.applyDamage(10, {
			outcome: 'fullDamage',
			roll,
			ignoreArmor: true,
		});

		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('applies armor reduction per roll when only some grouped rolls are critical', async () => {
		const actor = {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'heavy',
					hp: {
						value: 20,
						temp: 0,
						max: 20,
					},
				},
			},
			update: vi.fn().mockResolvedValue(undefined),
		};

		globals().fromUuidSync.mockReturnValue({ actor });

		const nonCriticalRoll = createSerializedDamageRoll({
			diceResults: [4],
			flatBonus: 2,
			isCritical: false,
		});
		const criticalRoll = createSerializedDamageRoll({
			diceResults: [6],
			flatBonus: 3,
			isCritical: true,
		});

		const message = createActivationMessage();
		await message.applyDamage(15, {
			outcome: 'fullDamage',
			rolls: [nonCriticalRoll, criticalRoll],
		});

		expect(actor.applyDamage).toHaveBeenCalledWith(11);
	});
});

describe('NimbleChatMessage.cardDamage.breakdown — totals', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
	});

	// Battleaxe hit: 1d10 (rolled 5) + 5 + 10[Fury Dice] + 4[Fury Dice] + 18 = 42.
	function battleaxeRoll() {
		return {
			class: 'DamageRoll',
			formula: '1d10 + 5 + 10 + 4 + 18',
			total: 42,
			isCritical: false,
			excludedPrimaryDieValue: 0,
			terms: [
				{ number: 1, faces: 10, results: [{ result: 5, active: true, discarded: false }] },
				{ operator: '+' },
				{ number: 5 },
				{ operator: '+' },
				{ number: 10, options: { flavor: 'Fury Dice' } },
				{ operator: '+' },
				{ number: 4, options: { flavor: 'Fury Dice' } },
				{ operator: '+' },
				{ number: 18 },
			],
		};
	}

	// Mirrors the effects tree shape produced by the attack flow: a base damage
	// node whose on-hit outcome node inherits its roll (see processNodes).
	function createDamageMessage(params: {
		roll: object;
		isMiss?: boolean;
		isCritical?: boolean;
		ignoreArmor?: boolean;
		targets?: string[];
		on?: Record<string, object[]>;
	}) {
		return new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: params.targets ?? ['Scene.scene.Token.token'],
				isCritical: params.isCritical ?? false,
				isMiss: params.isMiss ?? false,
				activation: {
					effects: [
						{
							id: 'dmg',
							type: 'damage',
							formula: '1d10',
							damageType: 'slashing',
							ignoreArmor: params.ignoreArmor ?? false,
							canCrit: true,
							canMiss: true,
							roll: params.roll,
							parentNode: null,
							parentContext: null,
							on: params.on ?? {
								hit: [
									{ id: 'dmg-hit', type: 'damageOutcome', parentNode: 'dmg', parentContext: 'hit' },
								],
							},
						},
					],
				},
			},
		} as unknown as ChatMessage.CreateData);
	}

	it('returns the full displayed total for an unarmored target', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: { system: { attributes: { armor: 'none' } } },
		});

		const message = createDamageMessage({ roll: battleaxeRoll() });

		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(42);
	});

	it('returns the armor-reduced total for a heavy-armor target (Fury Dice count as dice)', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: { system: { attributes: { armor: 'heavy' } } },
		});

		const message = createDamageMessage({ roll: battleaxeRoll() });

		// Dice = d10 5 + Fury 10 + 4 = 19; heavy halves to ceil(9.5) = 10; +5/+18 dropped.
		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(10);
	});

	it('ignores armor for the preview when the damage ignores armor', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: { system: { attributes: { armor: 'heavy' } } },
		});

		const message = createDamageMessage({ roll: battleaxeRoll(), ignoreArmor: true });

		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(42);
	});

	it('applies a crit once when both On Critical Hit and On Hit hold a Damage Outcome', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: { system: { attributes: { armor: 'none' } } },
		});

		const message = createDamageMessage({
			roll: { class: 'DamageRoll', formula: '1d6', total: 6, isCritical: true },
			isCritical: true,
			on: {
				criticalHit: [
					{
						id: 'dmg-crit',
						type: 'damageOutcome',
						outcome: 'halfDamage',
						parentNode: 'dmg',
						parentContext: 'criticalHit',
					},
				],
				hit: [
					{
						id: 'dmg-hit',
						type: 'damageOutcome',
						outcome: 'fullDamage',
						parentNode: 'dmg',
						parentContext: 'hit',
					},
				],
			},
		});

		// The crit bucket's outcome decides what the roll does: half of 6 is 3, once.
		expect(message.effectNodes.flat().map((node) => node.id)).toEqual(['dmg-crit']);
		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(3);
	});

	it('returns null for a miss so the target list shows no preview', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: { system: { attributes: { armor: 'none' } } },
		});

		const message = createDamageMessage({ roll: battleaxeRoll(), isMiss: true });

		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBeNull();
	});

	it('counts a disposition-targeted damage node once when its outcome child is also surfaced', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: { system: { attributes: { armor: 'none' } } },
		});

		const message = new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: {
					effects: [
						{
							id: 'dmg',
							type: 'damage',
							formula: '1d10',
							damageType: 'slashing',
							targetDisposition: 'hostile',
							canCrit: true,
							canMiss: true,
							roll: battleaxeRoll(),
							parentNode: null,
							parentContext: null,
							on: {
								hit: [
									{ id: 'dmg-hit', type: 'damageOutcome', parentNode: 'dmg', parentContext: 'hit' },
								],
							},
						},
					],
				},
			},
		} as unknown as ChatMessage.CreateData);

		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(42);
	});

	it('returns null when the card has no applicable damage rolls', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: { system: { attributes: { armor: 'none' } } },
		});

		const message = createActivationMessage();

		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBeNull();
	});

	it('returns null when the target token does not resolve to an actor', () => {
		globals().fromUuidSync.mockReturnValue(null);

		const message = createDamageMessage({ roll: battleaxeRoll() });

		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBeNull();
	});

	it('subtracts the target damage reductions so the preview matches applied damage', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: {
				system: {
					attributes: { armor: 'heavy' },
					damageReductions: [{ value: 3, damageTypes: [] }],
				},
			},
		});

		const message = createDamageMessage({ roll: battleaxeRoll() });

		// Heavy armor total is 10 (see above); untyped reduction of 3 leaves 7.
		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(7);
	});

	it('credits the banked one-shot reduction against the first damage roll only', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: {
				system: { attributes: { armor: 'none' } },
				effects: [
					{
						id: 'banked-effect',
						disabled: false,
						flags: { [SYSTEM_ID]: { bankedDamageReduction: 6 } },
					},
				],
			},
		});

		const damageNode = (id: string) => ({
			id,
			type: 'damage',
			formula: '2d6',
			damageType: 'slashing',
			ignoreArmor: false,
			canCrit: true,
			canMiss: true,
			roll: createSerializedDamageRoll({ diceResults: [4, 6] }),
			parentNode: null,
			parentContext: null,
			on: {
				hit: [{ id: `${id}-hit`, type: 'damageOutcome', parentNode: id, parentContext: 'hit' }],
			},
		});

		const message = new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: { effects: [damageNode('dmg-a'), damageNode('dmg-b')] },
			},
		} as unknown as ChatMessage.CreateData);

		// Each roll totals 10; the 6-point bank is consumed by the first apply,
		// so the preview must show (10 - 6) + 10 = 14 rather than 4 + 4 = 8.
		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(14);
	});

	it('applies type-scoped reductions to the preview using the damage node type', () => {
		globals().fromUuidSync.mockReturnValue({
			actor: {
				system: {
					attributes: { armor: 'none' },
					damageReductions: [
						{ value: 5, damageTypes: ['slashing'] },
						{ value: 2, damageTypes: ['fire'] },
					],
				},
			},
		});

		// createDamageMessage's damage node is slashing: only the slashing entry applies.
		const message = createDamageMessage({ roll: battleaxeRoll() });

		expect(message.cardDamage.breakdown('Scene.scene.Token.token')?.total ?? null).toBe(37);
	});
});

describe('NimbleChatMessage.effectNodes', () => {
	function spellCard(damageOverrides: Record<string, unknown> = {}) {
		return new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: [],
				isCritical: false,
				isMiss: false,
				activation: {
					effects: [
						{
							id: 'dmg',
							type: 'damage',
							formula: '1d6',
							damageType: 'slashing',
							canCrit: true,
							canMiss: true,
							roll: { class: 'DamageRoll', total: 5 },
							parentNode: null,
							parentContext: null,
							on: {
								hit: [
									{
										id: 'dmg-hit',
										type: 'damageOutcome',
										outcome: 'fullDamage',
										parentNode: 'dmg',
										parentContext: 'hit',
									},
								],
							},
							...damageOverrides,
						},
					],
				},
			},
		} as unknown as ChatMessage.CreateData);
	}

	function damageIds(message: NimbleChatMessage) {
		return message.effectNodes
			.flat()
			.filter((node) => node.type === 'damage' || node.type === 'damageOutcome')
			.map((node) => node.id);
	}

	it('shows the damage roll once on a hit', () => {
		expect(damageIds(spellCard())).toEqual(['dmg-hit']);
	});

	it('shows the damage roll once when Target Disposition is Any', () => {
		expect(damageIds(spellCard({ targetDisposition: 'any' }))).toEqual(['dmg-hit']);
	});

	it('shows the damage roll once when Target Disposition is Hostile', () => {
		expect(damageIds(spellCard({ targetDisposition: 'hostile' }))).toEqual(['dmg-hit']);
	});
});

describe('NimbleChatMessage — a damage node nested under another damage node', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn().mockReturnValue({
			actor: { system: { attributes: { armor: 'none' } } },
			name: 'Test Token',
		});
	});

	/** Damage -> On Hit -> Damage -> On Hit -> Damage Outcome. */
	function nestedCard(nestedOverrides: Record<string, unknown> = {}) {
		return new NimbleChatMessage({
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: {
					effects: [
						{
							id: 'root',
							type: 'damage',
							formula: '1d6',
							damageType: 'slashing',
							canCrit: true,
							canMiss: true,
							roll: createSerializedDamageRoll({ diceResults: [5] }),
							parentNode: null,
							parentContext: null,
							on: {
								hit: [
									{
										id: 'nested',
										type: 'damage',
										formula: '1d4',
										damageType: 'necrotic',
										roll: createSerializedDamageRoll({ diceResults: [3] }),
										parentNode: 'root',
										parentContext: 'hit',
										on: {
											hit: [
												{
													id: 'nested-hit',
													type: 'damageOutcome',
													outcome: 'fullDamage',
													parentNode: 'nested',
													parentContext: 'hit',
												},
											],
										},
										...nestedOverrides,
									},
								],
							},
						},
					],
				},
			},
		} as unknown as ChatMessage.CreateData);
	}

	it('counts the nested roll once, so Apply Damage does not double it', () => {
		// The nested node and its outcome child carry the same roll. Counting
		// both removes twice the rolled damage from the target's real HP.
		const breakdown = nestedCard().cardDamage.breakdown('Scene.scene.Token.token');

		expect(breakdown?.components).toHaveLength(1);
		expect(breakdown?.total).toBe(3);
	});

	it('counts a nested roll that has no outcome child of its own', () => {
		// The shape the shipped Shatter uses for its critical-hit bonus damage.
		const breakdown = nestedCard({ on: {} }).cardDamage.breakdown('Scene.scene.Token.token');

		expect(breakdown?.components).toHaveLength(1);
		expect(breakdown?.total).toBe(3);
	});
});

describe('NimbleChatMessage.applyDamage — damage reduction', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
	});

	function createReductionActor(damageReductions: object[]) {
		return {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: 'none',
					hp: { value: 10, temp: 0, max: 10 },
				},
				damageReductions,
			},
			update: vi.fn().mockResolvedValue(undefined),
		};
	}

	it('subtracts untyped reductions from the applied damage', async () => {
		const actor = createReductionActor([{ value: 3, damageTypes: [] }]);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('sums multiple matching reductions', async () => {
		const actor = createReductionActor([
			{ value: 3, damageTypes: [] },
			{ value: 2, damageTypes: ['fire'] },
		]);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('applies type-scoped reductions only when the damage type matches', async () => {
		const actor = createReductionActor([{ value: 4, damageTypes: ['lightning'] }]);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).toHaveBeenCalledWith(8);
	});

	it('does not apply type-scoped reductions when the damage type is unknown', async () => {
		const actor = createReductionActor([{ value: 4, damageTypes: ['lightning'] }]);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(8);
	});

	it('applies untyped reductions even when the damage type is unknown', async () => {
		const actor = createReductionActor([{ value: 4, damageTypes: [] }]);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(4);
	});

	it('still applies reductions when armor is ignored', async () => {
		const actor = createReductionActor([{ value: 3, damageTypes: [] }]);
		actor.system.attributes.armor = 'heavy';
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage', ignoreArmor: true });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('subtracts the reduction after armor halving', async () => {
		const actor = createReductionActor([{ value: 3, damageTypes: [] }]);
		actor.system.attributes.armor = 'heavy';
		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({ diceResults: [6, 6] });

		const message = createActivationMessage();
		await message.applyDamage(12, { outcome: 'fullDamage', roll });

		// Heavy armor halves the dice total (12 -> 6), then the reduction applies.
		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('shows no-damage feedback when the reduction absorbs everything', async () => {
		const actor = createReductionActor([{ value: 10, damageTypes: [] }]);
		globals().fromUuidSync.mockReturnValue({
			actor,
			name: 'Raging Berserker',
		});

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage' });

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(globals().ui.notifications.info).toHaveBeenCalledWith('No damage to apply.');
	});

	it('notifies the GM when only one of two targets is fully absorbed by reduction', async () => {
		const protectedActor = createReductionActor([{ value: 10, damageTypes: [] }]);
		const exposedActor = createReductionActor([]);

		globals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid.endsWith('protected')
				? { actor: protectedActor, name: 'Raging Berserker' }
				: { actor: exposedActor, name: 'Bystander' },
		);

		const message = createActivationMessage([
			'Scene.scene.Token.protected',
			'Scene.scene.Token.exposed',
		]);
		await message.applyDamage(8, { outcome: 'fullDamage' });

		expect(protectedActor.applyDamage).not.toHaveBeenCalled();
		expect(exposedActor.applyDamage).toHaveBeenCalledWith(8);
		expect(globals().ui.notifications.info).toHaveBeenCalledWith(
			expect.stringContaining('Raging Berserker'),
		);
	});

	function withBankedReduction(actor: object, value: number) {
		const target = actor as {
			effects?: object[];
			deleteEmbeddedDocuments?: ReturnType<typeof vi.fn>;
		};
		target.effects = [
			{
				id: 'banked-effect',
				disabled: false,
				flags: { [SYSTEM_ID]: { bankedDamageReduction: value } },
			},
		];
		target.deleteEmbeddedDocuments = vi.fn().mockResolvedValue(undefined);
		return target.deleteEmbeddedDocuments;
	}

	it('subtracts a banked one-shot reduction and clears its effect after application', async () => {
		const actor = createReductionActor([]);
		const deleteEffects = withBankedReduction(actor, 6);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(4);
		expect(deleteEffects).toHaveBeenCalledWith('ActiveEffect', ['banked-effect']);
	});

	it('combines banked reduction with damageReduction rule entries', async () => {
		const actor = createReductionActor([{ value: 2, damageTypes: [] }]);
		withBankedReduction(actor, 3);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('consumes the banked reduction even when it absorbs the damage entirely', async () => {
		const actor = createReductionActor([]);
		const deleteEffects = withBankedReduction(actor, 20);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage' });

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(deleteEffects).toHaveBeenCalledWith('ActiveEffect', ['banked-effect']);
	});

	it('applies the banked reduction to only the first entry when one actor is targeted via two tokens', async () => {
		const actor = createReductionActor([]);
		const deleteEffects = withBankedReduction(actor, 6);
		globals().fromUuidSync.mockImplementation(() => ({ actor }));

		const message = createActivationMessage(['Scene.scene.Token.a', 'Scene.scene.Token.b']);
		await message.applyDamage(10, { outcome: 'fullDamage' });

		// The one-shot bank absorbs a single application, not one per token.
		expect(actor.applyDamage).toHaveBeenNthCalledWith(1, 4);
		expect(actor.applyDamage).toHaveBeenNthCalledWith(2, 10);
		expect(deleteEffects).toHaveBeenCalledTimes(1);
	});

	it('keeps Apply Damage available when the bank absorbs the damage entirely', () => {
		const actor = createReductionActor([]);
		withBankedReduction(actor, 20);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();

		// The bank is spent by the Apply click even on full absorption, so the
		// button must stay live; otherwise the one-shot bank survives forever.
		expect(message.cardDamage.canApply(8, { outcome: 'fullDamage' })).toBe(true);
	});

	it('does not consume the banked reduction when only previewing or checking applicability', () => {
		const actor = createReductionActor([]);
		const deleteEffects = withBankedReduction(actor, 6);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		message.cardDamage.canApply(10, { outcome: 'fullDamage' });

		expect(deleteEffects).not.toHaveBeenCalled();
		expect(actor.update).not.toHaveBeenCalled();
	});

	it('ignores malformed reduction entries', async () => {
		const actor = createReductionActor([
			{ value: Number.NaN, damageTypes: [] },
			{ value: -2, damageTypes: [] },
			{ value: 'nonsense', damageTypes: [] },
			{ value: 2, damageTypes: 'notAnArray' },
			{ value: 3, damageTypes: [] },
		]);
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage' });

		// Only the well-formed entries apply: 2 (invalid damageTypes treated as untyped) + 3.
		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});
});

describe('NimbleChatMessage.applyDamage — resistance, immunity, and vulnerability', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
	});

	function createResistanceActor(config: {
		armor?: 'none' | 'medium' | 'heavy';
		damageReductions?: object[];
		damageResistances?: string[];
		damageImmunities?: string[];
		damageVulnerabilities?: string[];
	}) {
		return {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				attributes: {
					armor: config.armor ?? 'none',
					hp: { value: 10, temp: 0, max: 10 },
					damageResistances: config.damageResistances ?? [],
					damageImmunities: config.damageImmunities ?? [],
					damageVulnerabilities: config.damageVulnerabilities ?? [],
				},
				damageReductions: config.damageReductions ?? [],
			},
			update: vi.fn().mockResolvedValue(undefined),
		};
	}

	/**
	 * A hero's `attributes.armor` is a schema object feeding the Defend reaction,
	 * not the monster armor string. Heroes are therefore unarmored as far as the
	 * damage pipeline is concerned.
	 */
	function createCharacterActor(config: {
		damageResistances?: string[];
		damageImmunities?: string[];
		damageVulnerabilities?: string[];
	}) {
		return {
			applyDamage: vi.fn().mockResolvedValue(undefined),
			type: 'character',
			effects: [],
			system: {
				attributes: {
					armor: { baseValue: '@dexterity', components: [], hint: '', value: 4 },
					hp: { value: 10, temp: 0, max: 10 },
					damageResistances: config.damageResistances ?? [],
					damageImmunities: config.damageImmunities ?? [],
					damageVulnerabilities: config.damageVulnerabilities ?? [],
				},
				damageReductions: [],
			},
			update: vi.fn().mockResolvedValue(undefined),
		};
	}

	function withBankedReduction(actor: object, value: number) {
		const target = actor as {
			effects?: object[];
			deleteEmbeddedDocuments?: ReturnType<typeof vi.fn>;
		};
		target.effects = [
			{
				id: 'banked-effect',
				disabled: false,
				flags: { [SYSTEM_ID]: { bankedDamageReduction: value } },
			},
		];
		target.deleteEmbeddedDocuments = vi.fn().mockResolvedValue(undefined);
		return target.deleteEmbeddedDocuments;
	}

	it('halves damage for a half-mode reduction entry, rounding up', async () => {
		const actor = createResistanceActor({
			damageReductions: [{ value: 0, damageTypes: [], mode: 'half' }],
		});
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('halves before subtracting flat reductions', async () => {
		const actor = createResistanceActor({
			damageReductions: [
				{ value: 0, damageTypes: [], mode: 'half' },
				{ value: 2, damageTypes: [] },
			],
		});
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage' });

		// 10 -> 5 (half) -> 3 (flat reduction).
		expect(actor.applyDamage).toHaveBeenCalledWith(3);
	});

	it('halves damage for a matching attributes.damageResistances entry', async () => {
		const actor = createResistanceActor({ damageResistances: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('does not apply typed resistance when the damage type is unknown or different', async () => {
		const actor = createResistanceActor({ damageResistances: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'cold' });
		await message.applyDamage(10, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenNthCalledWith(1, 10);
		expect(actor.applyDamage).toHaveBeenNthCalledWith(2, 10);
	});

	it('halves only once when multiple resistance sources match', async () => {
		const actor = createResistanceActor({
			damageReductions: [{ value: 0, damageTypes: ['fire'], mode: 'half' }],
			damageResistances: ['fire'],
		});
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('applies no damage to an actor immune to the damage type', async () => {
		const actor = createResistanceActor({ damageImmunities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor, name: 'Cinder Elemental' });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).not.toHaveBeenCalled();
	});

	it('does not apply immunity when the damage type is unknown', async () => {
		const actor = createResistanceActor({ damageImmunities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('doubles damage against an unarmored actor vulnerable to the damage type', async () => {
		const actor = createResistanceActor({ damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).toHaveBeenCalledWith(20);
	});

	it('doubles the already-halved damage on a halfDamage outcome', async () => {
		const actor = createResistanceActor({ damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(5, { outcome: 'halfDamage', damageType: 'fire' });

		expect(actor.applyDamage).toHaveBeenCalledWith(10);
	});

	it('ignores heavy armor instead of doubling when the vulnerable target is armored', async () => {
		const actor = createResistanceActor({ armor: 'heavy', damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({ diceResults: [6], flatBonus: 2 });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage', damageType: 'fire', roll });

		// Heavy armor would halve the dice and drop the +2; vulnerability bypasses both.
		expect(actor.applyDamage).toHaveBeenCalledWith(8);
	});

	it('ignores medium armor when the vulnerable target is armored', async () => {
		const actor = createResistanceActor({ armor: 'medium', damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({ diceResults: [6], flatBonus: 2 });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage', damageType: 'fire', roll });

		// Medium armor would drop the +2 modifier; vulnerability bypasses it.
		expect(actor.applyDamage).toHaveBeenCalledWith(8);
	});

	it('doubles damage against a vulnerable character, whose Armor value is a Defend stat', async () => {
		const actor = createCharacterActor({ damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({ diceResults: [6], flatBonus: 2 });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage', damageType: 'fire', roll });

		// The schema-object armor must not read as medium/heavy monster armor, so
		// the hero takes the unarmored doubling rather than an armor bypass.
		expect(actor.applyDamage).toHaveBeenCalledWith(16);
	});

	it('halves damage against a resistant character without touching its Armor value', async () => {
		const actor = createCharacterActor({ damageResistances: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({ diceResults: [6], flatBonus: 2 });

		const message = createActivationMessage();
		await message.applyDamage(8, { outcome: 'fullDamage', damageType: 'fire', roll });

		expect(actor.applyDamage).toHaveBeenCalledWith(4);
	});

	it('still doubles damage against an unarmored vulnerable target on an armor-ignoring card', async () => {
		const actor = createResistanceActor({ damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, {
			outcome: 'fullDamage',
			damageType: 'fire',
			ignoreArmor: true,
		});

		expect(actor.applyDamage).toHaveBeenCalledWith(20);
	});

	it('does not stack vulnerability onto an armor-ignoring card against an armored target', async () => {
		const actor = createResistanceActor({ armor: 'heavy', damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const roll = createSerializedDamageRoll({ diceResults: [6], flatBonus: 2 });

		const message = createActivationMessage();
		await message.applyDamage(8, {
			outcome: 'fullDamage',
			damageType: 'fire',
			ignoreArmor: true,
			roll,
		});

		// The card already bypasses armor, so vulnerability adds nothing.
		expect(actor.applyDamage).toHaveBeenCalledWith(8);
	});

	it('does not apply vulnerability when the damage type is unknown or different', async () => {
		const actor = createResistanceActor({ damageVulnerabilities: ['fire'] });
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'cold' });
		await message.applyDamage(10, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenNthCalledWith(1, 10);
		expect(actor.applyDamage).toHaveBeenNthCalledWith(2, 10);
	});

	it('zeroes damage when the target is both immune and vulnerable to the type', async () => {
		const actor = createResistanceActor({
			damageImmunities: ['fire'],
			damageVulnerabilities: ['fire'],
		});
		globals().fromUuidSync.mockReturnValue({ actor, name: 'Cinder Elemental' });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).not.toHaveBeenCalled();
	});

	it('does not consume a banked reduction when immunity already zeroes the hit', async () => {
		const actor = createResistanceActor({ damageImmunities: ['fire'] });
		const deleteEffects = withBankedReduction(actor, 6);
		globals().fromUuidSync.mockReturnValue({ actor, name: 'Cinder Elemental' });

		const message = createActivationMessage();
		await message.applyDamage(10, { outcome: 'fullDamage', damageType: 'fire' });

		expect(actor.applyDamage).not.toHaveBeenCalled();
		expect(deleteEffects).not.toHaveBeenCalled();
	});

	describe('cardDamage.breakdown', () => {
		function createModifierMessage(
			damageType = 'fire',
			options: { ignoreArmor?: boolean; outcome?: string } = {},
		) {
			return new NimbleChatMessage({
				type: 'spell',
				system: {
					targets: ['Scene.scene.Token.token'],
					isCritical: false,
					isMiss: false,
					activation: {
						effects: [
							{
								id: 'dmg',
								type: 'damage',
								formula: '1d6',
								damageType,
								ignoreArmor: options.ignoreArmor ?? false,
								canCrit: true,
								canMiss: true,
								roll: {
									class: 'DamageRoll',
									formula: '1d6',
									total: 6,
									isCritical: false,
									excludedPrimaryDieValue: 0,
									terms: [
										{
											number: 1,
											faces: 6,
											results: [{ result: 6, active: true, discarded: false }],
										},
									],
								},
								parentNode: null,
								parentContext: null,
								on: {
									hit: [
										{
											id: 'dmg-hit',
											type: 'damageOutcome',
											outcome: options.outcome ?? 'fullDamage',
											parentNode: 'dmg',
											parentContext: 'hit',
										},
									],
								},
							},
						],
					},
				},
			} as unknown as ChatMessage.CreateData);
		}

		function createMultiTypeMessage(components: { damageType: string; total: number }[]) {
			return new NimbleChatMessage({
				type: 'spell',
				system: {
					targets: ['Scene.scene.Token.token'],
					isCritical: false,
					isMiss: false,
					activation: {
						effects: components.map(({ damageType, total }) => ({
							id: `dmg-${damageType}`,
							type: 'damage',
							formula: `${total}`,
							damageType,
							ignoreArmor: false,
							canCrit: true,
							canMiss: true,
							roll: {
								class: 'DamageRoll',
								formula: `${total}`,
								total,
								isCritical: false,
								excludedPrimaryDieValue: 0,
								terms: [
									{
										number: 1,
										faces: total,
										results: [{ result: total, active: true, discarded: false }],
									},
								],
							},
							parentNode: null,
							parentContext: null,
							on: {
								hit: [
									{
										id: `dmg-${damageType}-hit`,
										type: 'damageOutcome',
										parentNode: `dmg-${damageType}`,
										parentContext: 'hit',
									},
								],
							},
						})),
					},
				},
			} as unknown as ChatMessage.CreateData);
		}

		function getModifiers(message: NimbleChatMessage): string[] {
			const breakdown = message.cardDamage.breakdown('Scene.scene.Token.token');
			return (
				breakdown?.components.flatMap((component) =>
					component.modifiers.map(({ label }) => label),
				) ?? []
			);
		}

		it('resolves each damage type separately on a multi-type attack', () => {
			const actor = createResistanceActor({
				damageImmunities: ['fire'],
				damageResistances: ['cold'],
			});
			globals().fromUuidSync.mockReturnValue({ actor });

			const breakdown = createMultiTypeMessage([
				{ damageType: 'fire', total: 10 },
				{ damageType: 'cold', total: 6 },
			]).cardDamage.breakdown('Scene.scene.Token.token');

			expect(breakdown?.components).toEqual([
				{
					damageType: 'fire',
					typeLabel: 'Fire',
					damageBeforeDefenses: 10,
					adjustedDamage: 0,
					modifiers: [{ kind: 'immune', label: 'immune to Fire (no damage)' }],
				},
				{
					damageType: 'cold',
					typeLabel: 'Cold',
					damageBeforeDefenses: 6,
					adjustedDamage: 3,
					modifiers: [{ kind: 'resistant', label: 'resistant to Cold (half damage)' }],
				},
			]);
			expect(breakdown?.total).toBe(3);
		});

		it('returns nothing for a target with no applicable modifiers', () => {
			const actor = createResistanceActor({});
			globals().fromUuidSync.mockReturnValue({ actor });

			const breakdown = createModifierMessage().cardDamage.breakdown('Scene.scene.Token.token');

			expect(breakdown?.components).toEqual([
				{
					damageType: 'fire',
					typeLabel: 'Fire',
					damageBeforeDefenses: 6,
					adjustedDamage: 6,
					modifiers: [],
				},
			]);
			expect(breakdown?.total).toBe(6);
		});

		it('reports the rolled and resolved damage per component', () => {
			const actor = createResistanceActor({ damageResistances: ['fire'] });
			globals().fromUuidSync.mockReturnValue({ actor });

			const breakdown = createModifierMessage().cardDamage.breakdown('Scene.scene.Token.token');

			expect(breakdown?.components[0]).toMatchObject({
				typeLabel: 'Fire',
				damageBeforeDefenses: 6,
				adjustedDamage: 3,
			});
			expect(breakdown?.total).toBe(3);
		});

		it('describes vulnerability against an unarmored target', () => {
			const actor = createResistanceActor({ damageVulnerabilities: ['fire'] });
			globals().fromUuidSync.mockReturnValue({ actor });

			const breakdown = createModifierMessage().cardDamage.breakdown('Scene.scene.Token.token');

			expect(breakdown?.components[0]).toMatchObject({
				damageBeforeDefenses: 6,
				adjustedDamage: 12,
				modifiers: [{ kind: 'vulnerable', label: 'vulnerable to Fire (double damage)' }],
			});
		});

		it('describes vulnerability as armor-bypassing against an armored target', () => {
			const actor = createResistanceActor({ armor: 'heavy', damageVulnerabilities: ['fire'] });
			globals().fromUuidSync.mockReturnValue({ actor });

			expect(getModifiers(createModifierMessage())).toEqual(['vulnerable to Fire (ignores armor)']);
		});

		it('omits the vulnerability modifier when the card already ignores armor', () => {
			const actor = createResistanceActor({ armor: 'heavy', damageVulnerabilities: ['fire'] });
			globals().fromUuidSync.mockReturnValue({ actor });

			// Vulnerability changed nothing here, so it should not be credited.
			expect(getModifiers(createModifierMessage('fire', { ignoreArmor: true }))).toEqual([]);
		});

		it('still credits vulnerability on an armor-ignoring card when the target is unarmored', () => {
			const actor = createResistanceActor({ damageVulnerabilities: ['fire'] });
			globals().fromUuidSync.mockReturnValue({ actor });

			expect(getModifiers(createModifierMessage('fire', { ignoreArmor: true }))).toEqual([
				'vulnerable to Fire (double damage)',
			]);
		});

		it('reports damage before defenses after the outcome has already scaled it', () => {
			const actor = createResistanceActor({ damageVulnerabilities: ['fire'] });
			globals().fromUuidSync.mockReturnValue({ actor });

			const breakdown = createModifierMessage('fire', {
				outcome: 'halfDamage',
			}).cardDamage.breakdown('Scene.scene.Token.token');

			// The 6-point roll halves to 3 before defenses, then vulnerability doubles it.
			expect(breakdown?.components[0]).toMatchObject({
				damageBeforeDefenses: 3,
				adjustedDamage: 6,
			});
		});

		it('describes immunity and resistance, and credits no reduction it never spent', () => {
			const actor = createResistanceActor({
				damageImmunities: ['fire'],
				damageResistances: ['fire'],
				damageReductions: [
					{ value: 0, damageTypes: [], mode: 'half', label: 'Stone Skin' },
					{ value: 3, damageTypes: ['fire'], label: 'Frost Ward' },
					{ value: 2, damageTypes: [] },
				],
			});
			// Neither the flat reductions nor the bank are credited here: immunity
			// zeroes the packet, so nothing is left for them to subtract and they
			// survive for a later hit.
			withBankedReduction(actor, 6);
			globals().fromUuidSync.mockReturnValue({ actor });

			expect(getModifiers(createModifierMessage())).toEqual([
				'immune to Fire (no damage)',
				'resistant to Fire (half damage)',
				'Stone Skin (half damage)',
			]);
		});

		it('describes the flat reductions the attack actually spent', () => {
			const actor = createResistanceActor({
				damageReductions: [
					{ value: 3, damageTypes: ['fire'], label: 'Frost Ward' },
					{ value: 2, damageTypes: [] },
				],
			});
			globals().fromUuidSync.mockReturnValue({ actor });

			expect(getModifiers(createModifierMessage())).toEqual([
				'Frost Ward (-3)',
				'damage reduction (-2)',
			]);
		});

		it('describes an unsourced banked reduction on the component that consumes it', () => {
			const actor = createResistanceActor({});
			withBankedReduction(actor, 6);
			globals().fromUuidSync.mockReturnValue({ actor });

			expect(getModifiers(createModifierMessage())).toEqual(['damage reduction (-6)']);
		});

		it('names the banking feature when the banked effect carries a source', () => {
			const actor = createResistanceActor({});
			const target = actor as unknown as { effects?: object[] };
			target.effects = [
				{
					id: 'banked-effect',
					disabled: false,
					flags: {
						[SYSTEM_ID]: {
							bankedDamageReduction: 8,
							bankedDamageReductionSource: 'That all you got?!',
						},
					},
				},
			];
			globals().fromUuidSync.mockReturnValue({ actor });

			expect(getModifiers(createModifierMessage())).toEqual(['That all you got?! (-8)']);
		});

		it('excludes reductions scoped to damage types the card does not deal', () => {
			const actor = createResistanceActor({
				damageResistances: ['cold'],
				damageReductions: [{ value: 3, damageTypes: ['cold'], label: 'Frost Ward' }],
			});
			globals().fromUuidSync.mockReturnValue({ actor });

			expect(getModifiers(createModifierMessage('fire'))).toEqual([]);
		});
	});
});

describe('NimbleChatMessage.applyDamage — first attack each round', () => {
	type Combat = { id: string; round: number; started: boolean };

	function combatGame() {
		return globals().game as TestGlobals['game'] & { combat?: Combat | null };
	}

	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
		combatGame().combat = { id: 'combat-1', round: 1, started: true };
	});

	afterEach(() => {
		combatGame().combat = null;
	});

	function halvingActor(isOwner = true) {
		const stored: Record<string, unknown> = {};
		return {
			isOwner,
			applyDamage: vi.fn().mockResolvedValue(undefined),
			system: {
				[HALVE_FIRST_ATTACK_PATH]: true,
				attributes: {
					armor: 'none',
					hp: { value: 10, temp: 0, max: 10 },
					damageResistances: [] as string[],
					damageImmunities: [] as string[],
					damageVulnerabilities: [] as string[],
				},
				damageReductions: [] as object[],
			},
			update: vi.fn().mockResolvedValue(undefined),
			getFlag: (scope: string, key: string) => (scope === SYSTEM_ID ? stored[key] : undefined),
			clearStamp: () => {
				delete stored[FIRST_ATTACK_HALVE_FLAG];
			},
			setFlag: vi.fn(async (scope: string, key: string, value: unknown) => {
				if (scope === SYSTEM_ID) stored[key] = value;
			}),
		};
	}

	function attackMessage(id: string, attack = true) {
		return new NimbleChatMessage({
			id,
			type: 'spell',
			system: {
				targets: ['Scene.scene.Token.token'],
				isCritical: false,
				isMiss: false,
				activation: {
					effects: attack ? [{ type: 'damage', canCrit: true, canMiss: false }] : [],
				},
			},
		} as unknown as ChatMessage.CreateData);
	}

	it('halves the first hit and records the card', async () => {
		const actor = halvingActor();
		globals().fromUuidSync.mockReturnValue({ actor });

		await attackMessage('msg-1').applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
		expect(actor.setFlag).toHaveBeenCalledWith(SYSTEM_ID, FIRST_ATTACK_HALVE_FLAG, {
			combatId: 'combat-1',
			messageId: 'msg-1',
		});
	});

	it('does not halve a second hit in the same round', async () => {
		const actor = halvingActor();
		globals().fromUuidSync.mockReturnValue({ actor });

		await attackMessage('msg-1').applyDamage(9, { outcome: 'fullDamage' });
		await attackMessage('msg-2').applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenNthCalledWith(1, 5);
		expect(actor.applyDamage).toHaveBeenNthCalledWith(2, 9);
	});

	it('halves again only after the stamp is cleared, not when the round number changes', async () => {
		const actor = halvingActor();
		globals().fromUuidSync.mockReturnValue({ actor });

		await attackMessage('msg-1').applyDamage(9, { outcome: 'fullDamage' });
		combatGame().combat = { id: 'combat-1', round: 2, started: true };
		await attackMessage('msg-2').applyDamage(9, { outcome: 'fullDamage' });
		actor.clearStamp();
		await attackMessage('msg-3').applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenNthCalledWith(2, 9);
		expect(actor.applyDamage).toHaveBeenNthCalledWith(3, 5);
	});

	it('uses the halve when the first attack card targets the creature, also on a miss', async () => {
		const actor = halvingActor();
		globals().fromUuidSync.mockReturnValue({ actor });

		await attackMessage('msg-miss').claimFirstAttackHalves();
		await attackMessage('msg-2').claimFirstAttackHalves();
		await attackMessage('msg-2').applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.setFlag).toHaveBeenCalledTimes(1);
		expect(actor.setFlag).toHaveBeenCalledWith(SYSTEM_ID, FIRST_ATTACK_HALVE_FLAG, {
			combatId: 'combat-1',
			messageId: 'msg-miss',
		});
		expect(actor.applyDamage).toHaveBeenCalledWith(9);
	});

	it('does not write the stamp at apply time on a client that does not own the creature', async () => {
		const actor = halvingActor(false);
		globals().fromUuidSync.mockReturnValue({ actor });

		await attackMessage('msg-1').applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
		expect(actor.setFlag).not.toHaveBeenCalled();
	});

	it('a card that claimed the halve still halves its own damage', async () => {
		const actor = halvingActor();
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = attackMessage('msg-1');
		await message.claimFirstAttackHalves();
		await message.applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenCalledWith(5);
	});

	it('still halves the same card after it is applied', async () => {
		const actor = halvingActor();
		globals().fromUuidSync.mockReturnValue({ actor });

		const message = attackMessage('msg-1');
		await message.applyDamage(9, { outcome: 'fullDamage' });
		await message.applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenNthCalledWith(1, 5);
		expect(actor.applyDamage).toHaveBeenNthCalledWith(2, 5);
	});

	it('does not halve damage that is not an attack, or an attack outside a started combat', async () => {
		const actor = halvingActor();
		globals().fromUuidSync.mockReturnValue({ actor });

		await attackMessage('msg-1', false).applyDamage(9, { outcome: 'fullDamage' });
		combatGame().combat = { id: 'combat-1', round: 1, started: false };
		await attackMessage('msg-2').applyDamage(9, { outcome: 'fullDamage' });

		expect(actor.applyDamage).toHaveBeenNthCalledWith(1, 9);
		expect(actor.applyDamage).toHaveBeenNthCalledWith(2, 9);
		expect(actor.setFlag).not.toHaveBeenCalled();
	});
});

describe('NimbleChatMessage.applyDamage — half damage on a kill', () => {
	interface Creature {
		name: string;
		system: {
			attributes: {
				armor: 'none';
				hp: { value: number; temp: number; max: number };
				damageResistances: string[];
				damageImmunities: string[];
				damageVulnerabilities: string[];
			};
			damageReductions: object[];
		};
		applyDamage: ReturnType<typeof vi.fn>;
		update: ReturnType<typeof vi.fn>;
		getFlag: () => undefined;
		effects: object[];
	}

	function creature(name: string, hp: number): Creature {
		const actor: Creature = {
			name,
			effects: [],
			system: {
				attributes: {
					armor: 'none',
					hp: { value: hp, temp: 0, max: Math.max(hp, 10) },
					damageResistances: [],
					damageImmunities: [],
					damageVulnerabilities: [],
				},
				damageReductions: [],
			},
			update: vi.fn().mockResolvedValue(undefined),
			getFlag: () => undefined,
			applyDamage: vi.fn(async (amount: number) => {
				actor.system.attributes.hp.value = Math.max(0, actor.system.attributes.hp.value - amount);
			}),
		};
		return actor;
	}

	function dialogApi() {
		return (
			globalThis as unknown as {
				foundry: { applications: { api: { DialogV2: { wait?: ReturnType<typeof vi.fn> } } } };
			}
		).foundry.applications.api.DialogV2;
	}

	let quarry: Creature;
	let nearby: Creature;

	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
		globals().game.user.isGM = true;
		dialogApi().wait = vi.fn();
		quarry = creature('Quarry', 9);
		nearby = creature('Nearby', 20);
		const grid = { isGridless: true, size: 100 };
		const parent = { grid, tokens: [] as object[] };
		const killed = {
			id: 'dead',
			name: 'Quarry',
			x: 0,
			y: 0,
			width: 1,
			height: 1,
			actor: quarry,
			parent,
		};
		const near = {
			id: 'near',
			name: 'Nearby',
			x: 200,
			y: 0,
			width: 1,
			height: 1,
			actor: nearby,
			parent,
		};
		const hunterToken = {
			id: 'hunter',
			name: 'Hunter',
			x: -100,
			y: 0,
			width: 1,
			height: 1,
			actor: creature('Hunter', 20),
			parent,
		};
		parent.tokens = [hunterToken, killed, near];
		globals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === 'Scene.s.Token.dead' ? killed : null,
		);
		const item = { rules: [{ type: 'halfDamageOnKill', disabled: false, halfOnKill: () => 4 }] };
		const hunter = {
			items: { get: (id: string) => (id === 'throat' ? item : null) },
			getActiveTokens: () => [hunterToken],
		};
		const actors = Object.assign([], {
			get: (id: string) => (id === 'hunter' ? hunter : null),
		});
		(globalThis as unknown as { game: { actors: unknown } }).game.actors = actors;
	});

	afterEach(() => {
		delete dialogApi().wait;
		delete (globalThis as unknown as { game: { actors?: unknown } }).game.actors;
	});

	function attack(id: string) {
		return new NimbleChatMessage({
			id,
			type: 'spell',
			speaker: { actor: 'hunter' },
			flags: { [SYSTEM_ID]: { itemId: 'throat' } },
			system: {
				targets: ['Scene.s.Token.dead'],
				isCritical: false,
				isMiss: false,
				activation: {
					effects: [{ type: 'damage', canCrit: true, canMiss: false }],
				},
			},
		} as unknown as ChatMessage.CreateData);
	}

	it('deals half the rolled damage, rounded down, when the attack kills', async () => {
		dialogApi().wait?.mockResolvedValue('token:near');

		await attack('msg-kill').applyDamage(9, { outcome: 'fullDamage' });

		expect(quarry.applyDamage).toHaveBeenCalledWith(9);
		expect(nearby.applyDamage).toHaveBeenCalledWith(4);
	});

	it('deals nothing further when the splash is declined', async () => {
		dialogApi().wait?.mockResolvedValue('decline');

		await attack('msg-decline').applyDamage(9, { outcome: 'fullDamage' });

		expect(quarry.applyDamage).toHaveBeenCalledWith(9);
		expect(nearby.applyDamage).not.toHaveBeenCalled();
	});

	it('offers no splash when the creature survives', async () => {
		quarry.system.attributes.hp.value = 30;

		await attack('msg-live').applyDamage(9, { outcome: 'fullDamage' });

		expect(quarry.applyDamage).toHaveBeenCalledWith(9);
		expect(quarry.system.attributes.hp.value).toBe(21);
		expect(dialogApi().wait).not.toHaveBeenCalled();
		expect(nearby.applyDamage).not.toHaveBeenCalled();
	});
});

/** ------------------------------------------------------ */
/**              Incoming Attack Reactions                 */
/** ------------------------------------------------------ */

interface ReactionEntryFixture {
	id: string;
	kind: 'redirectToSelf' | 'spendPoolForDamage' | 'reroll';
	source: 'baseline' | 'rule';
	actorUuid: string;
	tokenUuid: string | null;
	targetTokenUuid: string | null;
	label: string;
	ruleId: string;
	itemUuid: string;
	used: boolean;
	outcomeTrigger?: 'always' | 'hit' | 'criticalHit';
}

function createReactionEntry(overrides: Partial<ReactionEntryFixture> = {}): ReactionEntryFixture {
	return {
		id: 'entry-1',
		kind: 'reroll',
		source: 'rule',
		actorUuid: 'Actor.reactor',
		tokenUuid: null,
		targetTokenUuid: 'Scene.scene.Token.victim',
		label: 'Fate Twist',
		ruleId: 'rule-1',
		// Empty itemUuid skips the rule-still-enabled revalidation
		itemUuid: '',
		used: false,
		...overrides,
	};
}

function createSerializedReactionRoll() {
	return {
		class: 'DamageRoll',
		formula: '1d6 + 2',
		originalFormula: '1d6 + 2',
		total: 8,
		isCritical: false,
		isMiss: false,
		options: { canCrit: false, canMiss: false, rollMode: 0, netRollMode: 0 },
		data: {},
	};
}

function createReactionMessage(params: {
	entries: ReactionEntryFixture[];
	targets?: string[];
	roll?: Record<string, unknown> | null;
	isCritical?: boolean;
}): NimbleChatMessage & {
	update: ReturnType<typeof vi.fn>;
	system: Record<string, unknown>;
} {
	const roll = params.roll === undefined ? createSerializedReactionRoll() : params.roll;
	const effects = roll
		? [
				{
					id: 'damage-node',
					type: 'damage',
					parentNode: null,
					parentContext: null,
					roll,
				},
			]
		: [];

	const message = new NimbleChatMessage({
		type: 'spell',
		system: {
			targets: params.targets ?? ['Scene.scene.Token.victim'],
			isCritical: params.isCritical ?? false,
			isMiss: false,
			activation: { effects },
			incomingReactions: params.entries,
		},
	} as unknown as ChatMessage.CreateData) as NimbleChatMessage & {
		update: ReturnType<typeof vi.fn>;
		system: Record<string, unknown>;
	};

	message.update = vi.fn().mockResolvedValue(undefined);
	(message as unknown as { _source: { rolls: string[] } })._source = {
		rolls: roll ? [JSON.stringify(roll)] : [],
	};

	return message;
}

type ReactionTestGlobals = TestGlobals & {
	game: TestGlobals['game'] & {
		user: { isGM: boolean; id?: string };
		users: { get: ReturnType<typeof vi.fn> };
	};
	ChatMessage: {
		create: ReturnType<typeof vi.fn>;
		getSpeaker: ReturnType<typeof vi.fn>;
	};
};

function reactionGlobals(): ReactionTestGlobals {
	return globalThis as unknown as ReactionTestGlobals;
}

function setupReactionGlobals(): void {
	reactionGlobals().fromUuidSync = vi.fn();
	reactionGlobals().game.user.isGM = true;
	reactionGlobals().game.users = {
		get: vi.fn((id: string) => (id === 'gm-user' ? { isGM: true } : null)),
	};
	reactionGlobals().ChatMessage.create = vi.fn().mockResolvedValue(undefined);
	reactionGlobals().ChatMessage.getSpeaker = vi.fn(() => ({ alias: 'Protector' }));
}

describe('NimbleChatMessage.resolveRedirectReaction', () => {
	const protectorActor = {
		name: 'Protector',
		type: 'character',
		img: 'icons/protector.png',
		permission: {},
	};

	function createRedirectEntry(
		overrides: Partial<ReactionEntryFixture> = {},
	): ReactionEntryFixture {
		return createReactionEntry({
			id: 'redirect-1',
			kind: 'redirectToSelf',
			source: 'baseline',
			actorUuid: 'Actor.protector',
			tokenUuid: 'Scene.scene.Token.protector',
			targetTokenUuid: 'Scene.scene.Token.victim',
			label: '',
			ruleId: '',
			...overrides,
		});
	}

	beforeEach(() => {
		setupReactionGlobals();
		reactionGlobals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === 'Scene.scene.Token.protector' ? { actor: protectorActor } : null,
		);
	});

	it('swaps the target for the protector in a single system update', async () => {
		const message = createReactionMessage({
			entries: [createRedirectEntry()],
			targets: ['Scene.scene.Token.victim', 'Scene.scene.Token.other'],
		});

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		expect(message.update).toHaveBeenCalledTimes(1);
		const updatePayload = message.update.mock.calls[0][0] as {
			system: { targets: string[]; incomingReactions: ReactionEntryFixture[] };
		};

		expect(updatePayload.system.targets).toEqual([
			'Scene.scene.Token.protector',
			'Scene.scene.Token.other',
		]);
		expect(updatePayload.system.incomingReactions[0].used).toBe(true);
	});

	it("gives the protector its own target-side rerolls, as the attack's new target", async () => {
		const lucky = {
			type: 'reroll',
			id: 'lucky',
			outcome: 'always',
			offersUseOn: (context: { side: string }) => context.side === 'target',
		};
		reactionGlobals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === 'Scene.scene.Token.protector'
				? { actor: { ...protectorActor, uuid: 'Actor.protector', rules: [lucky] } }
				: null,
		);
		const message = createReactionMessage({ entries: [createRedirectEntry()] });

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		const updatePayload = message.update.mock.calls[0][0] as {
			system: { incomingReactions: ReactionEntryFixture[] };
		};
		expect(updatePayload.system.incomingReactions).toContainEqual(
			expect.objectContaining({
				kind: 'reroll',
				ruleId: 'lucky',
				side: 'target',
				targetTokenUuid: 'Scene.scene.Token.protector',
				used: false,
			}),
		);
	});

	it('puts the protector in the place of the protected target, so a first-target reroll comes to them', async () => {
		const lucky = {
			type: 'reroll',
			id: 'lucky',
			outcome: 'always',
			offersUseOn: (context: { side: string }) => context.side === 'target',
		};
		reactionGlobals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === 'Scene.scene.Token.protector'
				? { actor: { ...protectorActor, uuid: 'Actor.protector', rules: [lucky] } }
				: null,
		);
		const message = createReactionMessage({
			entries: [createRedirectEntry()],
			targets: ['Scene.scene.Token.victim', 'Scene.scene.Token.other'],
		});
		(message.system as unknown as { activation: Record<string, unknown> }).activation.targets = {
			singleTargetAttack: true,
		};

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		const updatePayload = message.update.mock.calls[0][0] as {
			system: { targets: string[]; incomingReactions: ReactionEntryFixture[] };
		};
		expect(updatePayload.system.targets[0]).toBe('Scene.scene.Token.protector');
		expect(updatePayload.system.incomingReactions).toContainEqual(
			expect.objectContaining({ ruleId: 'lucky', targetTokenUuid: 'Scene.scene.Token.protector' }),
		);
	});

	it('moves a protector that is already a target into the place of the protected target', async () => {
		const lucky = {
			type: 'reroll',
			id: 'lucky',
			outcome: 'always',
			offersUseOn: (context: { side: string }) => context.side === 'target',
		};
		reactionGlobals().fromUuidSync.mockImplementation((uuid: string) =>
			uuid === 'Scene.scene.Token.protector'
				? { actor: { ...protectorActor, uuid: 'Actor.protector', rules: [lucky] } }
				: null,
		);
		const message = createReactionMessage({
			entries: [createRedirectEntry()],
			targets: [
				'Scene.scene.Token.victim',
				'Scene.scene.Token.other',
				'Scene.scene.Token.protector',
			],
		});
		(message.system as unknown as { activation: Record<string, unknown> }).activation.targets = {
			singleTargetAttack: true,
		};

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		const updatePayload = message.update.mock.calls[0][0] as {
			system: { targets: string[]; incomingReactions: ReactionEntryFixture[] };
		};
		expect(updatePayload.system.targets).toEqual([
			'Scene.scene.Token.protector',
			'Scene.scene.Token.other',
		]);
		expect(updatePayload.system.incomingReactions).toContainEqual(
			expect.objectContaining({ ruleId: 'lucky', targetTokenUuid: 'Scene.scene.Token.protector' }),
		);
	});

	it('moves the open Movement Offers from the old target to the protector', async () => {
		const RollGlobal = Roll as unknown as Record<string, unknown>;
		const saved = { replace: RollGlobal.replaceFormulaData, safeEval: RollGlobal.safeEval };
		RollGlobal.replaceFormulaData = (formula: string) => formula;
		RollGlobal.safeEval = (expression: string) => Number(expression);
		const sourceActor = { getRollData: () => ({}), system: { attributes: {} } };
		reactionGlobals().fromUuidSync.mockImplementation((uuid: string) => {
			if (uuid === 'Scene.scene.Token.protector') {
				return { name: 'Protector', actor: { ...protectorActor, getRollData: () => ({}) } };
			}
			if (uuid === 'Scene.scene.Token.source') return { name: 'Source', actor: sourceActor };
			return null;
		});

		const message = createReactionMessage({
			entries: [createRedirectEntry()],
			targets: ['Scene.scene.Token.victim'],
		});
		const moveNode = {
			id: 'push',
			type: 'move',
			kind: 'forced',
			recipient: 'targets',
			distance: '2',
			distanceBySize: {},
			ignoreDifficultTerrain: false,
			direction: 'away',
			parentNode: null,
			parentContext: null,
		};
		const system = message.system as unknown as { activation: { effects: unknown[] } } & Record<
			string,
			unknown
		>;
		system.activation.effects.push(moveNode);
		system.movementOffers = [
			{
				id: 'push.victim',
				nodeId: 'push',
				tokenUuid: 'Scene.scene.Token.victim',
				name: 'Victim',
				kind: 'forced',
				spaces: 2,
				ignoreDifficultTerrain: true,
				state: 'open',
				usedBy: null,
				movedSpaces: null,
				stopped: false,
				conditional: false,
			},
		];
		(message as unknown as { speaker: unknown }).speaker = { scene: 'scene', token: 'source' };

		try {
			await message.resolveRedirectReaction('redirect-1', 'gm-user');
		} finally {
			RollGlobal.replaceFormulaData = saved.replace;
			RollGlobal.safeEval = saved.safeEval;
		}

		const payload = message.update.mock.calls[0][0] as {
			system: { movementOffers: { tokenUuid: string; state: string; spaces: number }[] };
		};
		expect(payload.system.movementOffers).toEqual([
			expect.objectContaining({
				tokenUuid: 'Scene.scene.Token.protector',
				state: 'open',
				spaces: 2,
			}),
		]);
	});

	it('marks every entry tied to the original target as used, leaving other targets live', async () => {
		const message = createReactionMessage({
			entries: [
				createRedirectEntry(),
				createRedirectEntry({
					id: 'redirect-2',
					actorUuid: 'Actor.other-protector',
					tokenUuid: 'Scene.scene.Token.other-protector',
				}),
				// The original target's own reroll offer is moot once the attack
				// no longer targets them.
				createReactionEntry({ id: 'reroll-1' }),
				createReactionEntry({
					id: 'reroll-other-target',
					targetTokenUuid: 'Scene.scene.Token.bystander',
				}),
			],
		});

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		const updatePayload = message.update.mock.calls[0][0] as {
			system: { incomingReactions: ReactionEntryFixture[] };
		};
		const entriesById = new Map(
			updatePayload.system.incomingReactions.map((entry) => [entry.id, entry]),
		);

		expect(entriesById.get('redirect-1')?.used).toBe(true);
		expect(entriesById.get('reroll-1')?.used).toBe(true);
		expect(entriesById.get('reroll-other-target')?.used).toBe(false);
	});

	it('takes off the other Interposes for that target, so the card names only the hero who Interposed', async () => {
		const message = createReactionMessage({
			entries: [
				createRedirectEntry(),
				// The same hero's row with its own Interpose, and another hero's Interpose.
				createRedirectEntry({ id: 'redirect-own', source: 'rule', ruleId: 'windborne' }),
				createRedirectEntry({
					id: 'redirect-2',
					actorUuid: 'Actor.other-protector',
					tokenUuid: 'Scene.scene.Token.other-protector',
				}),
				createRedirectEntry({
					id: 'redirect-other-target',
					targetTokenUuid: 'Scene.scene.Token.other',
				}),
			],
			targets: ['Scene.scene.Token.victim', 'Scene.scene.Token.other'],
		});

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		const updatePayload = message.update.mock.calls[0][0] as {
			system: { incomingReactions: ReactionEntryFixture[] };
		};
		expect(
			updatePayload.system.incomingReactions
				.filter((entry) => entry.kind === 'redirectToSelf')
				.map(({ id, used }) => ({ id, used })),
		).toEqual([
			{ id: 'redirect-1', used: true },
			{ id: 'redirect-other-target', used: false },
		]);
	});

	describe('the Interpose line', () => {
		const user = () => reactionGlobals().game.user as { isActiveGM?: boolean };

		function attackCard(whisper: string[] = []) {
			const message = createReactionMessage({ entries: [createRedirectEntry()] });
			Object.defineProperty(message, 'id', { value: 'attack-card' });
			Object.assign(message, { whisper });
			return message;
		}

		function eventsWritten(message: ReturnType<typeof attackCard>) {
			return message.update.mock.calls
				.map(([changes]) => (changes as Record<string, unknown>)[`flags.${SYSTEM_ID}.events`])
				.find(Boolean) as Array<Record<string, unknown>> | undefined;
		}

		function expectReactionCard() {
			expect(reactionGlobals().ChatMessage.create).toHaveBeenCalledWith(
				expect.objectContaining({
					type: 'reaction',
					system: expect.objectContaining({
						actorName: 'Protector',
						reactionType: 'interpose',
						targets: ['Scene.scene.Token.victim'],
					}),
				}),
			);
		}

		beforeEach(() => {
			user().isActiveGM = true;
		});

		afterEach(() => {
			delete user().isActiveGM;
		});

		it('names the protector and the protected target on a public attack card', async () => {
			reactionGlobals().fromUuidSync.mockImplementation((uuid: string) => {
				if (uuid === 'Scene.scene.Token.protector') return { actor: protectorActor };
				if (uuid === 'Scene.scene.Token.victim') return { name: 'Victim' };
				return null;
			});
			const message = attackCard();

			await message.resolveRedirectReaction('redirect-1', 'gm-user');

			expect(eventsWritten(message)).toEqual([
				expect.objectContaining({
					id: 'interpose.redirect-1',
					kind: 'interpose',
					text: {
						key: 'NIMBLE.chat.events.interpose.text',
						data: { name: 'Protector', target: 'Victim' },
					},
					about: ['Scene.scene.Token.protector', 'Scene.scene.Token.victim'],
				}),
			]);
		});

		it('posts no reaction card when the line is on a public attack card', async () => {
			const message = attackCard();

			await message.resolveRedirectReaction('redirect-1', 'gm-user');

			expect(reactionGlobals().ChatMessage.create).not.toHaveBeenCalled();
		});

		it('uses the no-target text when the protected target cannot be found', async () => {
			const message = attackCard();

			await message.resolveRedirectReaction('redirect-1', 'gm-user');

			expect(eventsWritten(message)).toEqual([
				expect.objectContaining({
					text: expect.objectContaining({ key: 'NIMBLE.chat.events.interpose.textNoTarget' }),
				}),
			]);
		});

		it('posts the reaction card, and no line, for a whispered attack card', async () => {
			const message = attackCard(['gm-user']);

			await message.resolveRedirectReaction('redirect-1', 'gm-user');

			expect(eventsWritten(message)).toBeUndefined();
			expectReactionCard();
		});

		describe('with a feature that gives an attack on Interpose', () => {
			const strikeRule = {
				type: 'grantActivation',
				id: 'strike',
				label: 'Quickstrike',
				trigger: 'onInterpose',
				free: true,
				weaponKind: 'unarmed',
				appliesTo: () => true,
			};
			const zephyr = {
				...protectorActor,
				uuid: 'Actor.protector',
				items: [
					{
						uuid: 'Actor.protector.Item.quickstrike',
						name: 'Quickstrike',
						rules: new Map([['strike', strikeRule]]),
					},
				],
			};

			beforeEach(() => {
				reactionGlobals().fromUuidSync.mockImplementation((uuid: string) =>
					uuid === 'Scene.scene.Token.protector' ? { actor: zephyr } : null,
				);
			});

			const line = expect.objectContaining({
				targetActorUuid: 'Actor.protector',
				label: 'Quickstrike',
				sourceItemUuid: 'Actor.protector.Item.quickstrike',
				free: true,
				weaponKind: 'unarmed',
				used: false,
			});

			it('gives the protector the attack line on the public attack card', async () => {
				const message = attackCard();
				Object.assign(message.system, { grantedActionOffers: [] });

				await message.resolveRedirectReaction('redirect-1', 'gm-user');

				expect(message.update).toHaveBeenCalledWith({ system: { grantedActionOffers: [line] } });
				expect(reactionGlobals().ChatMessage.create).not.toHaveBeenCalled();
			});

			it('puts the attack line on the reaction card when the attack card is whispered', async () => {
				const message = attackCard(['gm-user']);
				Object.assign(message.system, { grantedActionOffers: [] });

				await message.resolveRedirectReaction('redirect-1', 'gm-user');

				expect(reactionGlobals().ChatMessage.create).toHaveBeenCalledWith(
					expect.objectContaining({
						system: expect.objectContaining({
							reactionType: 'interpose',
							grantedActionOffers: [line],
						}),
					}),
				);
			});
		});

		it('posts the reaction card when no GM can write the line', async () => {
			user().isActiveGM = false;
			const message = attackCard();

			await message.resolveRedirectReaction('redirect-1', 'gm-user');

			expect(eventsWritten(message)).toBeUndefined();
			expectReactionCard();
		});
	});

	it('tells a hero whose Interpose another hero took first that it was refused', async () => {
		reactionGlobals().game.user.id = 'gm-user';
		globals().ui.notifications.warn.mockClear();
		const message = createReactionMessage({
			entries: [
				createRedirectEntry(),
				createRedirectEntry({
					id: 'redirect-2',
					actorUuid: 'Actor.other',
					tokenUuid: 'Scene.scene.Token.other',
				}),
			],
		});
		message.update.mockImplementation(async (changes: { system?: Record<string, unknown> }) => {
			Object.assign(message.system, changes.system ?? {});
		});

		await message.resolveRedirectReaction('redirect-1', 'gm-user');
		message.update.mockClear();
		await message.resolveRedirectReaction('redirect-2', 'gm-user');

		expect(message.update).not.toHaveBeenCalled();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.incomingReactions.useFailed'),
		);
	});

	describe('an Interpose that a hero claimed first', () => {
		const GM = { userId: 'gm-user', viaSocket: false };

		function twoHeroes() {
			reactionGlobals().game.user.id = 'gm-user';
			globals().ui.notifications.warn.mockClear();
			const message = createReactionMessage({
				entries: [
					createRedirectEntry(),
					createRedirectEntry({
						id: 'redirect-2',
						actorUuid: 'Actor.other',
						tokenUuid: 'Scene.scene.Token.other',
					}),
				],
			});
			message.update.mockImplementation(async (changes: { system?: Record<string, unknown> }) => {
				Object.assign(message.system, changes.system ?? {});
			});
			return message;
		}

		it('refuses another hero an Interpose for that ally, and lets the claimer Interpose', async () => {
			const message = twoHeroes();

			expect(await claimInterposeOnCard(message, 'redirect-1', GM)).toBe(true);
			expect(await message.resolveRedirectReaction('redirect-2', 'gm-user')).toBe(false);
			expect(message.update).not.toHaveBeenCalled();
			expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
				localize('NIMBLE.chat.incomingReactions.useFailed'),
			);

			expect(await message.resolveRedirectReaction('redirect-1', 'gm-user')).toBe(true);
			expect(message.system.targets).toEqual(['Scene.scene.Token.protector']);
		});

		it('refuses a second claim for the same ally', async () => {
			const message = twoHeroes();

			expect(await claimInterposeOnCard(message, 'redirect-1', GM)).toBe(true);
			expect(await claimInterposeOnCard(message, 'redirect-2', GM)).toBe(false);
			expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
				localize('NIMBLE.chat.incomingReactions.useFailed'),
			);
			releaseInterposeClaim(message.id ?? '', 'redirect-1', GM);
		});

		it('lets another hero Interpose once the claim is given back', async () => {
			const message = twoHeroes();

			await claimInterposeOnCard(message, 'redirect-1', GM);
			releaseInterposeClaim(message.id ?? '', 'redirect-1', GM);

			expect(await message.resolveRedirectReaction('redirect-2', 'gm-user')).toBe(true);
		});

		it('lets another hero Interpose once a claim that was not used has run out', async () => {
			const message = twoHeroes();
			const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
			await claimInterposeOnCard(message, 'redirect-1', GM);
			now.mockReturnValue(1_000 + 60_000);

			expect(await message.resolveRedirectReaction('redirect-2', 'gm-user')).toBe(true);
			now.mockRestore();
		});

		it('refuses a claim for an Interpose that is no longer on the card', async () => {
			const message = twoHeroes();
			await message.resolveRedirectReaction('redirect-1', 'gm-user');

			expect(await claimInterposeOnCard(message, 'redirect-2', GM)).toBe(false);
		});
	});

	it('refuses an entry with no protector token', async () => {
		reactionGlobals().game.user.id = 'gm-user';
		globals().ui.notifications.warn.mockClear();
		const message = createReactionMessage({
			entries: [createRedirectEntry({ tokenUuid: null })],
		});

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		expect(message.update).not.toHaveBeenCalled();
		expect(globals().ui.notifications.warn).toHaveBeenCalledWith(
			localize('NIMBLE.chat.incomingReactions.useFailed'),
		);
	});

	it('still applies the target swap when the protector cannot be resolved for the announcement', async () => {
		reactionGlobals().fromUuidSync.mockReturnValue(null);
		const message = createReactionMessage({ entries: [createRedirectEntry()] });

		await message.resolveRedirectReaction('redirect-1', 'gm-user');

		expect(message.update).toHaveBeenCalledTimes(1);
		expect(reactionGlobals().ChatMessage.create).not.toHaveBeenCalled();
	});
});

describe('healing that goes to the one who used the item', () => {
	function selfHealingMessage(total = 7, node: Record<string, unknown> = {}) {
		const actor = {
			uuid: 'Actor.hero',
			name: 'Hero',
			system: { attributes: { hp: { value: 10, temp: 0, max: 20 } } },
			applyHealing: vi.fn(async function (this: { system: unknown }, amount: number) {
				foundry.utils.setProperty(this, 'system.attributes.hp.temp', amount);
			}),
			setTempHP: vi.fn(async () => undefined),
		};
		const message = new NimbleChatMessage({
			type: 'feature',
			speaker: { actor: 'hero' },
			system: { targets: [], isCritical: false, isMiss: false, activation: { effects: [] } },
		} as unknown as ChatMessage.CreateData);
		message.update = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(message, 'effectNodes', {
			get: () => [
				[
					{
						id: 'temp',
						type: 'healing',
						healingType: 'tempHealing',
						recipient: 'self',
						roll: { total },
						...node,
					},
				],
			],
		});
		const globals = globalThis as unknown as Record<string, unknown>;
		globals.fromUuidSync = vi.fn((uuid: string) => (uuid === actor.uuid ? actor : null));
		vi.spyOn(
			NimbleChatMessage as unknown as { getSpeakerActor(): unknown },
			'getSpeakerActor',
		).mockReturnValue(actor);
		return { actor, message };
	}

	afterEach(() => {
		vi.restoreAllMocks();
		delete (globalThis as unknown as { game: { settings?: unknown } }).game.settings;
	});

	it('goes to the user with no target, and tells who got it on the card', async () => {
		const { actor, message } = selfHealingMessage();

		await message.applySelfHealing();

		expect(actor.applyHealing).toHaveBeenCalledWith(7, 'tempHealing', { quiet: true });
		const changes = (message.update as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
		expect(changes['system.appliedHealing'].temp.targets[0]).toMatchObject({
			uuid: 'Actor.hero',
			newTempHp: 7,
		});
	});

	it('waits for a click with Feature Effects off', async () => {
		(globalThis as unknown as { game: { settings?: unknown } }).game.settings = {
			get: (_scope: string, key: string) => !key.includes('RuleEffects'),
		};
		const { actor, message } = selfHealingMessage();

		await message.applySelfHealing();

		expect(actor.applyHealing).not.toHaveBeenCalled();
	});

	it('waits for its button when it applies on a click', async () => {
		const { actor, message } = selfHealingMessage(7, { waitsForClick: true });

		await message.applySelfHealing();

		expect(actor.applyHealing).not.toHaveBeenCalled();
		expect(message.update).not.toHaveBeenCalled();
	});

	it('leaves temp healing that an Apply Effect step gives to that step', async () => {
		const { actor, message } = selfHealingMessage();
		(message.system as unknown as { activation: { effects: unknown[] } }).activation.effects = [
			{ id: 'temp', type: 'healing', healingType: 'tempHealing', recipient: 'self' },
			{
				id: 'fx',
				type: 'applyEffect',
				effectId: 'e1',
				recipient: 'self',
				tempHealingNodeId: 'temp',
			},
		];

		await message.applySelfHealing();

		expect(actor.applyHealing).not.toHaveBeenCalled();
		expect(message.update).not.toHaveBeenCalled();
	});
});

describe('NimbleChatMessage.effectNodes — a hit step scoped to one feature', () => {
	const weaponDamage = {
		id: 'dmg',
		type: 'damage',
		formula: '1d8',
		damageType: 'slashing',
		canCrit: true,
		canMiss: true,
		parentNode: null,
		parentContext: null,
		on: {},
	};

	function grantingFeatureRule() {
		const actor = { uuid: 'Actor.hero' };
		const item = { actor, isEmbedded: true, name: 'Feature', uuid: 'Actor.hero.Item.f' };
		const rule = new ApplyConditionRule(
			{
				type: 'applyCondition',
				id: 'scoped',
				label: 'Scoped',
				condition: 'smoldering',
				trigger: 'onHit',
				attackOrigin: 'rally',
			} as never,
			{ parent: item as never, strict: false },
		);
		Object.assign(rule, {
			id: 'scoped',
			condition: 'smoldering',
			trigger: 'onHit',
			attackOrigin: 'rally',
		});
		return rule;
	}

	function card(type: string, origin: string | null, activation: Record<string, unknown>) {
		return new NimbleChatMessage({
			type,
			speaker: { actor: 'hero' },
			flags: origin ? { [SYSTEM_ID]: { origin: { uuid: 'Item.x', identifier: origin } } } : {},
			system: { targets: [], isCritical: false, isMiss: false, activation },
		} as unknown as ChatMessage.CreateData);
	}

	function stepIds(message: NimbleChatMessage): string[] {
		return message.effectNodes
			.flat()
			.filter((node) => node.type === 'applyEffect')
			.map((node) => node.id);
	}

	beforeEach(() => {
		const rule = grantingFeatureRule();
		(globalThis as unknown as { game: Record<string, unknown> }).game.actors = {
			get: (id: string) => (id === 'hero' ? { rules: [rule] } : null),
		};
		globals().fromUuidSync = vi.fn().mockReturnValue(null);
	});

	afterEach(() => {
		delete (globalThis as unknown as { game: Record<string, unknown> }).game.actors;
	});

	it('gives the feature card itself, with no attack roll, no step', () => {
		const message = card('feature', 'rally', { effects: [], targets: { count: 1 } });

		expect(stepIds(message)).toEqual([]);
	});

	it('gives the card of an attack made through the feature that hits the step', () => {
		const message = card('object', 'rally', {
			effects: [weaponDamage],
			targets: { count: 1, attackType: 'reach' },
		});

		expect(stepIds(message)).toEqual(['apply-condition-scoped']);
	});

	it('gives a plain attack that hits no step', () => {
		const message = card('object', null, {
			effects: [weaponDamage],
			targets: { count: 1, attackType: 'reach' },
		});

		expect(stepIds(message)).toEqual([]);
	});
});

describe("NimbleChatMessage.effectNodes — an ally's attack made through another creature's feature", () => {
	const ORIGIN = 'Actor.owner.Item.rally';
	const weaponDamage = {
		id: 'dmg',
		type: 'damage',
		formula: '1d8',
		damageType: 'slashing',
		canCrit: true,
		canMiss: true,
		parentNode: null,
		parentContext: null,
		on: {},
	};

	function ownerRule(id: string, trigger: string, originAttacker: string, owner: object) {
		const item = { actor: owner, isEmbedded: true, name: 'Rally', uuid: ORIGIN };
		const rule = new ApplyConditionRule(
			{ type: 'applyCondition', id, condition: 'smoldering', trigger } as never,
			{ parent: item as never, strict: false },
		);
		Object.assign(rule, {
			id,
			condition: 'smoldering',
			trigger,
			attackOrigin: 'rally',
			originAttacker,
		});
		return rule;
	}

	function allyCard(isCritical: boolean) {
		return new NimbleChatMessage({
			type: 'object',
			speaker: { actor: 'ally' },
			flags: { [SYSTEM_ID]: { origin: { uuid: ORIGIN, identifier: 'rally' } } },
			system: {
				targets: [],
				isCritical,
				isMiss: false,
				activation: { effects: [weaponDamage], targets: { count: 1, attackType: 'reach' } },
			},
		} as unknown as ChatMessage.CreateData);
	}

	function stepIds(message: NimbleChatMessage): string[] {
		return message.effectNodes
			.flat()
			.filter((node) => node.type === 'applyEffect')
			.map((node) => node.id);
	}

	beforeEach(() => {
		const owner: { uuid: string; rules: unknown[] } = { uuid: 'Actor.owner', rules: [] };
		owner.rules.push(
			ownerRule('hit-anyone', 'onHit', 'anyone', owner),
			ownerRule('crit-anyone', 'onCrit', 'anyone', owner),
			ownerRule('hit-self', 'onHit', 'self', owner),
		);
		const ally = { uuid: 'Actor.ally', rules: [] };
		(globalThis as unknown as { game: Record<string, unknown> }).game.actors = {
			get: (id: string) => (id === 'ally' ? ally : null),
		};
		globals().fromUuidSync = vi.fn((uuid: string) => (uuid === ORIGIN ? { actor: owner } : null));
	});

	afterEach(() => {
		delete (globalThis as unknown as { game: Record<string, unknown> }).game.actors;
	});

	it('gets the hit step of the rule set to You and allies, and not the one set to You only', () => {
		expect(stepIds(allyCard(false))).toEqual(['apply-condition-hit-anyone']);
	});

	it('gets the crit step of the rule set to You and allies on a crit', () => {
		expect(stepIds(allyCard(true))).toEqual(['apply-condition-crit-anyone']);
	});
});
