import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { setUserIsGm, unidentifiedRing } from '../../../tests/fixtures/unidentifiedObject.ts';
import { MockRollConstructor } from '../../../tests/mocks/foundry.js';
import { keyPressStore } from '../../stores/keyPressStore.js';
import { ChargePoolRuleConfig } from '../../utils/chargePool/chargePoolRuleConfig.js';
import { UseReceipt } from '../../utils/cost/useReceipt.js';
import { DicePoolRuleConfig } from '../../utils/dicePool/dicePoolRuleConfig.js';
import { findNodesByContexts } from '../../utils/treeManipulation/findNodesByContexts.js';
import { ItemActivationManager, testDependencies } from '../ItemActivationManager.js';

/** Mock roll instance interface */
interface MockRollInstance {
	evaluate: ReturnType<typeof vi.fn>;
	toJSON: ReturnType<typeof vi.fn>;
	primaryDie?: unknown;
}

/** Mock actor interface for testing */
interface MockActor {
	uuid: string;
	token: { uuid: string } | null;
	getRollData: ReturnType<typeof vi.fn>;
	type?: string;
	// Only the charge-pool paths read these, so they stay optional rather than
	// forcing every fixture to describe an inventory it does not have.
	flags?: Record<string, unknown>;
	items?: { contents: MockItem[]; get(id: string): MockItem | undefined };
	rules?: unknown[];
	system: {
		savingThrows: {
			strength: { mod: number };
			dexterity: { mod: number };
			will: { mod: number };
			intelligence: { mod: number };
		};
		levelUpHistory?: Array<Record<string, unknown>>;
		resources?: { mana?: { current: number; max: number }; highestUnlockedSpellTier?: number };
	};
}

/** Mock item interface for testing */
interface MockItem {
	type: string;
	name: string;
	actor: MockActor | null;
	id?: string;
	flags?: Record<string, unknown>;
	rules?: Map<string, Record<string, unknown>>;
	update?: ReturnType<typeof vi.fn>;
	system: {
		/** The manager reads it as it reads `activationData`: any shape the activation can have. */
		activation: Record<string, any>;
		tier?: number;
		scaling?: { mode: string; deltas?: unknown[]; choices?: unknown[] };
	};
}

const mockReconstructEffectsTree = vi.fn();

// Mock dependencies - create proper vi.fn() based mocks that work as constructors
// The key is to use vi.fn() directly so all spy methods work, and have it return mock instances

function createMockRollInstance(): MockRollInstance {
	return {
		evaluate: vi.fn().mockResolvedValue(undefined),
		toJSON: vi.fn().mockReturnValue({ total: 0 }),
	};
}

// Create DamageRoll as vi.fn() that returns mock instances when called with 'new'
const MockDamageRoll = vi.fn(function DamageRollMock(
	this: MockRollInstance,
	_formula: string,
	_data?: unknown,
	_options?: unknown,
) {
	const instance = createMockRollInstance();
	return instance;
}) as ReturnType<typeof vi.fn>;

const DamageRoll = MockDamageRoll;

// Dialog constructor mocks, injected through testDependencies because module
// mocks cannot intercept the manager's dialog imports (tests/setup.ts loads
// the real module graph before any test-file mocks register). The manager
// awaits `dialog.render(true)` and then `dialog.promise`, so each mock
// instance provides both; `dialogState.result` controls what the promise
// resolves to (null/undefined simulates a cancelled dialog).
const dialogState = { result: undefined as unknown };

function createMockDialogInstance() {
	return {
		render: vi.fn().mockResolvedValue(undefined),
		promise: Promise.resolve(dialogState.result),
	};
}

const MockItemActivationConfigDialog = vi.fn(function ItemActivationConfigDialogMock() {
	return createMockDialogInstance();
});

const MockSpellUpcastDialog = vi.fn(function SpellUpcastDialogMock() {
	return createMockDialogInstance();
});

// Helper function to create a mock implementation that handles 'new' correctly
// Returns the mockInstance directly since vitest doesn't properly bind 'this' for class mocks
function createMockConstructorImplementation(mockInstance: MockRollInstance) {
	// When a constructor returns an object, that object becomes the result of 'new'
	return function MockConstructor() {
		return mockInstance;
	};
}

const MockRoll = (
	globalThis as unknown as { foundry: { dice: { Roll: ReturnType<typeof vi.fn> } } }
).foundry.dice.Roll;

describe('ItemActivationManager.getData (rolls)', () => {
	let mockItem: MockItem;
	let mockActor: MockActor;
	let manager: ItemActivationManager;

	beforeEach(() => {
		vi.clearAllMocks();
		const gameGlobal = globalThis as unknown as { game: { user: { targets: unknown[] } } };
		if (!gameGlobal.game?.user?.targets) {
			gameGlobal.game.user.targets = [];
		}
		MockDamageRoll.mockClear();
		// Reset MockRoll to default implementation
		MockRoll.mockImplementation(MockRollConstructor);
		// Reset reconstructEffectsTree mock - clear call history
		mockReconstructEffectsTree.mockReset();
		// Set default implementations for overrides
		mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects || []);
		Object.assign(testDependencies, {
			DamageRoll: MockDamageRoll,
			reconstructEffectsTree: mockReconstructEffectsTree,
			ItemActivationConfigDialog: MockItemActivationConfigDialog,
			SpellUpcastDialog: MockSpellUpcastDialog,
		});

		// Create mock actor
		mockActor = {
			uuid: 'actor-uuid-123',
			token: {
				uuid: 'token-uuid-456',
			},
			getRollData: vi.fn(() => ({ level: 1, strength: 10 })),
			system: {
				savingThrows: {
					strength: { mod: 2 },
					dexterity: { mod: 1 },
					will: { mod: 3 },
					intelligence: { mod: 0 },
				},
			},
		};

		// Create mock item
		mockItem = {
			type: 'weapon',
			name: 'Test Item',
			actor: mockActor,
			system: {
				activation: {
					effects: [],
				},
			},
		};

		// Create manager instance - cast mock to expected type
		manager = new ItemActivationManager(
			mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
			{},
		);
	});

	it('uses the cast selected on Companions for a shared ability', () => {
		Object.assign(mockItem, { id: 'bite' });
		Object.assign(mockActor.system, {
			summonNeeds: [{ itemId: 'bite', summonIdentifier: 'wolf' }],
		});
		Object.assign(mockActor, {
			getFlag: () =>
				['first', 'second'].map((id) => ({ id, summonIdentifier: 'wolf', tokenIds: [], count: 1 })),
		});
		const ability = mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0];
		expect(new ItemActivationManager(ability, { summonId: 'second' }).summon?.id).toBe('second');
		expect(new ItemActivationManager(ability, { summonId: 'gone' }).summon).toBeUndefined();
		expect(new ItemActivationManager(ability, {}).summon?.id).toBe('first');
	});

	describe('Item types that return empty array', () => {
		it.each([['ancestry'], ['background'], ['boon'], ['class'], ['subclass']])(
			'should return empty array for %s item type',
			async (itemType) => {
				mockItem.type = itemType;
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true },
				);

				const result = await manager.getData();

				expect(result.rolls).toEqual([]);
				// flattenEffectsTree is not called for these item types
			},
		);
	});

	describe('Items with no effects', () => {
		it('should return empty array when activationData has no effects', async () => {
			mockItem.system.activation = { effects: [] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Set up mock for reconstructEffectsTree
			mockReconstructEffectsTree.mockReturnValue([]);

			const result = await manager.getData();

			expect(result.rolls).toEqual([]);
		});
	});

	describe('Saving throw effects', () => {
		it('should not create rolls for saving throw effects (targets roll from chat)', async () => {
			const savingThrowNode: EffectNode = {
				id: 'save-1',
				type: 'savingThrow',
				savingThrowType: 'strength',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [savingThrowNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([savingThrowNode]);

			const result = await manager.getData();

			// Saving throws should not create rolls during activation
			// Targets roll their saves from the chat card button instead
			expect(result.rolls).toEqual([]);
		});

		it('should include saving throw node in activation data without roll', async () => {
			const savingThrowNode: EffectNode = {
				id: 'save-1',
				type: 'savingThrow',
				savingThrowType: 'will',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [savingThrowNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([savingThrowNode]);

			const result = await manager.getData();

			// The activation data should still include the saving throw node
			// so the chat card can display the save DC and button
			expect(result.activation).not.toBeNull();
			expect(mockReconstructEffectsTree).toHaveBeenCalled();
		});
	});

	describe('the save DC of a use', () => {
		const RollGlobal = Roll as unknown as {
			replaceFormulaData?: (formula: string, data: Record<string, unknown>) => string;
			safeEval?: (expression: string) => number;
		};
		const original = { replace: RollGlobal.replaceFormulaData, safeEval: RollGlobal.safeEval };

		beforeEach(() => {
			RollGlobal.replaceFormulaData = (formula, data) =>
				formula.replace(/@(\w+)/g, (match, term: string) => String(data[term] ?? match));
			RollGlobal.safeEval = (expression) =>
				Function('max', `"use strict"; return (${expression});`)(Math.max) as number;
			mockActor.type = 'character';
			mockActor.getRollData = vi.fn(() => ({ key: 3, damageTaken: 14 }));
		});

		afterEach(() => {
			RollGlobal.replaceFormulaData = original.replace;
			RollGlobal.safeEval = original.safeEval;
		});

		const saveNode = (saveDC: string) =>
			({
				id: 'save-1',
				type: 'savingThrow',
				savingThrowType: 'strength',
				saveDC,
				parentContext: null,
				parentNode: null,
			}) as unknown as EffectNode;
		const cardDC = (activation: unknown) =>
			(activation as { effects: Array<{ saveDC?: unknown }> }).effects[0]?.saveDC;

		it('puts the number on the card, worked out from the user now', async () => {
			const node = saveNode('max(10, @damageTaken)');
			mockItem.system.activation = { effects: [node] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([node]);

			const result = await manager.getData();

			expect(cardDC(result.activation)).toBe(14);
		});

		it('adds an upcast DC raise before it fixes the number', async () => {
			mockActor.items = { contents: [], get: () => undefined };
			mockActor.system.resources = {
				mana: { current: 10, max: 10 },
				highestUnlockedSpellTier: 5,
			};
			mockItem.type = 'spell';
			mockItem.system.tier = 1;
			mockItem.system.scaling = {
				mode: 'upcast',
				deltas: [
					{
						operation: 'addDC',
						value: 1,
						dice: null,
						condition: null,
						targetEffectId: 'save-1',
						durationType: null,
						maxDieFaces: null,
					},
				],
			};
			dialogState.result = { rollMode: 0, upcast: { manaToSpend: 3 } };
			mockItem.system.activation = { effects: [saveNode('')] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects);

			const chosen = await manager.choose();
			const result = await manager.getData();

			expect(chosen?.upcast?.upcastSteps).toBe(2);
			expect(cardDC(result.activation)).toBe(15);
		});
	});

	describe('Typed conditional-bonus damage', () => {
		it('rolls typed conditional damage as its own damage effect with the chosen type', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{
					fastForward: true,
					conditionalDamages: [{ formula: '2', damageType: 'fire', label: 'Quarry' }],
				},
			);
			mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects || []);

			// Primary node → DamageRoll; conditional damage → plain Roll. Give both a
			// concrete instance (the default MockRoll impl recurses on `new Roll`).
			vi.mocked(DamageRoll).mockImplementation(
				createMockConstructorImplementation({
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn().mockReturnValue({ total: 8 }),
				}),
			);
			MockRoll.mockImplementation(function conditionalRoll(this: unknown) {
				return {
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn(() => ({ total: 2 })),
				};
			});

			const result = await manager.getData();

			// One roll for the primary damage node, one for the typed conditional damage.
			expect(result.rolls).toHaveLength(2);
			const effects = result.activation?.effects as EffectNode[];
			const added = effects.find((n) => n.type === 'damage' && n.damageType === 'fire') as
				| { formula: string; roll?: unknown }
				| undefined;
			expect(added).toBeDefined();
			expect(added?.formula).toBe('2');
			expect(added?.roll).toBeDefined();
		});

		it('marks the damage of an item on its own step, which cannot crit and ignores no armor', async () => {
			mockItem.system.activation = {
				effects: [
					{
						id: 'damage-1',
						type: 'damage',
						damageType: 'bludgeoning',
						formula: '1d8',
						canCrit: true,
						canMiss: true,
						parentContext: null,
						parentNode: null,
					} as EffectNode,
				],
			};
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{
					fastForward: true,
					conditionalDamages: [
						{
							formula: '1d6+3',
							damageType: 'radiant',
							label: 'Assist Me',
							fromItemIdentifier: 'lifebinding-spirit',
						},
					],
				},
			);
			mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects || []);
			vi.mocked(DamageRoll).mockImplementation(
				createMockConstructorImplementation({
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn().mockReturnValue({ total: 8 }),
				}),
			);
			MockRoll.mockImplementation(function spiritRoll(this: unknown) {
				return {
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn(() => ({ total: 7 })),
				};
			});

			const result = await manager.getData();

			const spirit = (result.activation?.effects as EffectNode[]).find(
				(node) => node.type === 'damage' && node.damageType === 'radiant',
			) as Record<string, unknown> | undefined;
			expect(spirit).toMatchObject({
				fromItemIdentifier: 'lifebinding-spirit',
				formula: '1d6+3',
				canCrit: false,
			});
			expect(spirit?.ignoreArmor).toBeUndefined();
		});

		it('surfaces the typed conditional damage on a hit card', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{
					fastForward: true,
					conditionalDamages: [{ formula: '2', damageType: 'fire', label: 'Quarry' }],
				},
			);
			mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects || []);

			vi.mocked(DamageRoll).mockImplementation(
				createMockConstructorImplementation({
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn().mockReturnValue({ total: 8 }),
				}),
			);
			MockRoll.mockImplementation(function conditionalRoll(this: unknown) {
				return {
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn(() => ({ total: 2 })),
				};
			});

			const result = await manager.getData();

			const effects = result.activation?.effects as EffectNode[];
			const added = effects.find((n) => n.type === 'damage' && n.damageType === 'fire');
			const surfaced = findNodesByContexts([added as EffectNode], ['hit']);

			expect(surfaced).toHaveLength(1);
			expect(surfaced[0]).toMatchObject({ type: 'damageOutcome', parentNode: added?.id });
		});

		it('adds no extra effect when no typed conditional damage is supplied', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects || []);

			vi.mocked(DamageRoll).mockImplementation(
				createMockConstructorImplementation({
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn().mockReturnValue({ total: 8 }),
				}),
			);

			const result = await manager.getData();

			expect(result.rolls).toHaveLength(1);
			expect((result.activation?.effects as EffectNode[]).length).toBe(1);
		});
	});

	describe('Roll options', () => {
		it('should use rollMode from dialogData', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true, rollMode: 2 },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: true,
					canMiss: true,
					rollMode: 2,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
		});

		it('should use default rollMode 0 when not provided in dialogData', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: true,
					canMiss: true,
					rollMode: 0,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
		});

		it('should use actor.uuid when token is not available', async () => {
			mockActor.token = null;
			mockItem.actor = mockActor;

			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '1d8',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 5 }),
			};
			MockRoll.mockImplementation(function (this: unknown) {
				return mockRoll;
			});

			const result = await manager.getData();

			expect(result.rolls).toHaveLength(1);
			expect(MockRoll).toHaveBeenCalledWith('1d8', { level: 1, strength: 10, spent: 0 }, undefined);
		});
	});

	describe('Damage effects', () => {
		it('should prevent flunky NPC damage rolls from critting', async () => {
			mockActor.type = 'npc';
			(mockActor.system as Record<string, unknown>).details = { isFlunky: true };
			mockItem.actor = mockActor;

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 6 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d8',
				{ level: 1, strength: 10, spent: 0 },
				expect.objectContaining({
					canCrit: false,
					canMiss: true,
				}),
			);
		});

		it('should allow non-flunky NPC damage rolls to crit normally', async () => {
			mockActor.type = 'npc';
			(mockActor.system as Record<string, unknown>).details = { isFlunky: false };
			mockItem.actor = mockActor;

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 6 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d8',
				{ level: 1, strength: 10, spent: 0 },
				expect.objectContaining({
					canCrit: true,
					canMiss: true,
				}),
			);
		});

		it('should force minion damage rolls to miss on 1 and never crit', async () => {
			mockActor.type = 'minion';
			mockItem.actor = mockActor;

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: false,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: false,
					canMiss: true,
					rollMode: 0,
					minionPool: true,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
		});
		it('should create DamageRoll for first damage effect', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			const result = await manager.getData();

			expect(result.rolls).not.toBeNull();
			expect(result.rolls).toHaveLength(1);
			expect(result.rolls![0]).toBe(mockRoll);
			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: true,
					canMiss: true,
					rollMode: 0,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
			expect(mockRoll.evaluate).toHaveBeenCalled();
		});

		it('should use rollFormula from dialogData if provided', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 8 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			// Note: rollFormula would need to be passed through getData, but since fastForward
			// uses default dialogData, we test the node formula path
			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: true,
					canMiss: true,
					rollMode: 0,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
		});

		it('should pass primaryDieValue from dialogData', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 6 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			// Note: primaryDieValue would need to be passed through dialog, but fastForward
			// uses default dialogData, so we test the default path
			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: true,
					canMiss: true,
					rollMode: 0,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
		});

		it('should create regular Roll for subsequent damage effects', async () => {
			const firstDamageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			const secondDamageNode: EffectNode = {
				id: 'damage-2',
				type: 'damage',
				damageType: 'cold',
				formula: '1d4',
				canCrit: false,
				canMiss: false,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [firstDamageNode, secondDamageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([firstDamageNode, secondDamageNode]);

			const mockDamageRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			const mockRegularRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 3 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockDamageRoll));
			MockRoll.mockImplementation(function MockRollImpl(this: unknown) {
				return mockRegularRoll;
			});

			const result = await manager.getData();

			expect(result.rolls).not.toBeNull();
			expect(result.rolls).toHaveLength(2);
			expect(result.rolls![0]).toBe(mockDamageRoll);
			expect(result.rolls![1]).toBe(mockRegularRoll);
			expect(DamageRoll).toHaveBeenCalledTimes(1);
			// MockRoll constructor captures 3 args, third is undefined since not passed by caller
			expect(MockRoll).toHaveBeenCalledWith('1d4', { level: 1, strength: 10, spent: 0 }, undefined);
		});

		it('should use default formula "0" when formula is missing', async () => {
			const damageNode: EffectNode = {
				id: 'damage-2',
				type: 'damage',
				damageType: 'fire',
				formula: undefined,
				canCrit: false,
				canMiss: false,
				parentContext: null,
				parentNode: null,
			} as unknown as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			// First damage node should still create DamageRoll even without formula
			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 0 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'0',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: false,
					canMiss: false,
					rollMode: 0,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
		});

		it('should leave a deferred damage node unrolled for the card to roll', async () => {
			const deferredNode: EffectNode = {
				id: 'trap-damage',
				type: 'damage',
				damageType: 'necrotic',
				formula: '3d12',
				deferredRoll: true,
				canCrit: false,
				canMiss: false,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [deferredNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([deferredNode]);

			const result = await manager.getData();

			expect(result.rolls).toEqual([]);
			expect(DamageRoll).not.toHaveBeenCalled();
			expect(MockRoll).not.toHaveBeenCalled();
			expect(deferredNode).not.toHaveProperty('roll');
		});

		it('should let the next damage node claim the primary slot a deferred one skips', async () => {
			const deferredNode: EffectNode = {
				id: 'trap-damage',
				type: 'damage',
				damageType: 'necrotic',
				formula: '3d12',
				deferredRoll: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			const attackNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [deferredNode, attackNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([deferredNode, attackNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 6 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			// One DamageRoll, and it is the attack's: a skipped node must not spend
			// the crit/miss treatment the first *rolled* damage node is owed.
			expect(DamageRoll).toHaveBeenCalledTimes(1);
			expect(DamageRoll).toHaveBeenCalledWith(
				'1d8',
				{ level: 1, strength: 10, spent: 0 },
				expect.objectContaining({ canCrit: true, canMiss: true }),
			);
		});
	});

	describe('Healing effects', () => {
		it('should create regular Roll for healing effect', async () => {
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '1d8',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([healingNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 5 }),
			};
			MockRoll.mockImplementation(function (this: unknown) {
				return mockRoll;
			});

			const result = await manager.getData();

			expect(result.rolls).not.toBeNull();
			expect(result.rolls).toHaveLength(1);
			expect(result.rolls![0]).toBe(mockRoll);
			// MockRoll constructor captures 3 args, third is undefined since not passed by caller
			expect(MockRoll).toHaveBeenCalledWith('1d8', { level: 1, strength: 10, spent: 0 }, undefined);
			expect(mockRoll.evaluate).toHaveBeenCalled();
		});

		it('should use default formula "0" when healing formula is missing', async () => {
			const healingNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: undefined,
				parentContext: null,
				parentNode: null,
			} as unknown as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([healingNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 0 }),
			};
			MockRoll.mockImplementation(function (this: unknown) {
				return mockRoll;
			});

			await manager.getData();

			// MockRoll constructor captures 3 args, third is undefined since not passed by caller
			expect(MockRoll).toHaveBeenCalledWith('0', { level: 1, strength: 10, spent: 0 }, undefined);
		});
	});

	describe('a damage step that throws no dice', () => {
		const attack = {
			id: 'fang',
			type: 'damage',
			damageType: 'piercing',
			formula: '1d4',
			canCrit: true,
			canMiss: true,
			parentContext: null,
			parentNode: null,
		} as EffectNode;
		const supercharge = {
			id: 'super',
			type: 'damage',
			damageType: 'lightning',
			formula: '(@cost.mana)d8',
			parentContext: null,
			parentNode: null,
		} as EffectNode;
		const onMiss = {
			id: 'super-miss',
			type: 'damageOutcome',
			outcome: 'fullDamage',
			recipient: 'self',
			parentContext: 'miss',
			parentNode: 'super',
		} as EffectNode;

		async function useWithMana(mana: number) {
			mockActor.getRollData = vi.fn(() => ({ level: 1, cost: { mana } }));
			mockItem.system.activation = {
				effects: [attack, { ...supercharge, on: { miss: [onMiss] } } as EffectNode],
			};
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			const roll = (total: number) => ({
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total }),
			});
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(roll(3)));
			MockRoll.mockImplementation(function (this: unknown) {
				return roll(9);
			});
			const result = await manager.getData();
			const onCard = (mockReconstructEffectsTree.mock.calls.at(-1)?.[0] ?? []) as EffectNode[];
			return { rolls: result.rolls ?? [], onCard: onCard.map((node) => node.id) };
		}

		it('does not roll at 0 mana, and is not on the card with its outcomes', async () => {
			const { rolls, onCard } = await useWithMana(0);

			expect(rolls).toHaveLength(1);
			expect(onCard).toEqual(['fang']);
		});

		it('rolls when the mana gives dice', async () => {
			const { rolls, onCard } = await useWithMana(2);

			expect(rolls).toHaveLength(2);
			expect(onCard).toEqual(['fang', 'super', 'super-miss']);
		});
	});

	describe('Mixed effects', () => {
		it('should handle multiple different effect types', async () => {
			const savingThrowNode: EffectNode = {
				id: 'save-1',
				type: 'savingThrow',
				savingThrowType: 'strength',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '1d4',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [savingThrowNode, damageNode, healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([savingThrowNode, damageNode, healingNode]);

			const mockDamageRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			const mockHealingRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 3 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockDamageRoll));
			MockRoll.mockImplementation(function (this: unknown) {
				return mockHealingRoll;
			});

			const result = await manager.getData();

			// Only damage and healing create rolls; saving throws do not
			expect(result.rolls).not.toBeNull();
			expect(result.rolls).toHaveLength(2);
			expect(result.rolls![0]).toBe(mockDamageRoll);
			expect(result.rolls![1]).toBe(mockHealingRoll);
		});

		it('should update activationData.effects with reconstructed tree', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it

			const updatedNode = { ...damageNode, roll: { total: 4 } };
			mockReconstructEffectsTree.mockReturnValue([updatedNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			const result = await manager.getData();

			expect(mockReconstructEffectsTree).toHaveBeenCalled();
			expect(result.activation.effects).toEqual([updatedNode]);
		});
	});

	describe('Damage bonus integration', () => {
		it('should apply melee weapon damage bonus to melee weapon attacks', async () => {
			(mockActor.system as Record<string, unknown>).damageBonuses = [
				{ value: 5, damageType: 'bludgeoning', delivery: 'melee', source: 'weapon' },
			];
			mockItem.type = 'object';

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'bludgeoning',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode], targets: { attackType: 'reach' } };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 10 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith('1d8 + 5', expect.anything(), expect.anything());
		});

		describe('Primary Die Bonus rules', () => {
			function bonusRule(value: number, label = 'Unerring Judgment', delivery = 'melee') {
				return {
					type: 'primaryDieBonus',
					label: '',
					parentDocument: { name: label, uuid: `Item.${label}` },
					bonusFor: vi.fn((context: { delivery: string | null }) =>
						delivery === 'any' || context.delivery === delivery ? value : 0,
					),
				};
			}

			async function rollAttack(attackType: string, primaryDie: unknown = { faces: 8 }) {
				const damageNode = {
					id: 'damage-1',
					type: 'damage',
					damageType: 'slashing',
					formula: '1d8',
					canCrit: true,
					canMiss: true,
					parentContext: null,
					parentNode: null,
				} as EffectNode;
				mockItem.system.activation = {
					...mockItem.system.activation,
					effects: [damageNode],
					targets: { attackType },
				};
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true },
				);
				mockReconstructEffectsTree.mockReturnValue([damageNode]);
				vi.mocked(DamageRoll).mockImplementation(
					createMockConstructorImplementation({
						evaluate: vi.fn().mockResolvedValue(undefined),
						toJSON: vi.fn().mockReturnValue({ total: 4 }),
						primaryDie,
					}),
				);
				return manager.getData();
			}

			it('adds every matching bonus to the Primary Die and lists each one', async () => {
				mockActor.rules = [bonusRule(1), bonusRule(2, 'Create an Opening'), bonusRule(0, 'Off')];
				const result = await rollAttack('reach');
				expect(DamageRoll).toHaveBeenCalledWith(
					'1d8',
					expect.anything(),
					expect.objectContaining({ primaryDieModifier: 3 }),
				);
				expect(result.primaryDieBonuses).toEqual([
					{ label: 'Unerring Judgment', value: 1, itemUuid: 'Item.Unerring Judgment' },
					{ label: 'Create an Opening', value: 2, itemUuid: 'Item.Create an Opening' },
				]);
			});

			describe('Held Changes', () => {
				/** An effect with one Held Roll rule, as a Held Change is on a creature. */
				function heldRollEffect(id: string, name: string, rule: Record<string, unknown>) {
					return {
						id,
						name,
						origin: null,
						system: {
							rules: [{ id: `${id}-rule`, type: 'heldRoll', usedUp: true, ...rule }],
						},
						flags: {},
					};
				}

				function targetWithOpening() {
					const target = {
						uuid: 'Actor.ogre',
						isOwner: true,
						effects: [
							heldRollEffect('opening', 'Create an Opening', {
								heldKind: 'primaryDie',
								value: 1,
								whichRoll: 'attacksOnHolder',
							}),
						],
						deleteEmbeddedDocuments: vi.fn(async () => []),
						getFlag: () => undefined,
					};
					Object.assign(mockActor, { getFlag: () => undefined });
					const globals = globalThis as unknown as Record<string, any>;
					globals.game.user.targets = [{ actor: target, document: { uuid: 'Token.ogre' } }];
					globals.fromUuidSync = vi.fn(() => target);
					globals.canvas = { tokens: { placeables: [] }, scene: { tokens: [] } };
					return target;
				}

				afterEach(() => {
					const globals = globalThis as unknown as Record<string, any>;
					globals.game.user.targets = [];
					delete globals.fromUuidSync;
					delete globals.canvas;
				});

				it('adds the change to the Primary Die, names it, and the roll spends it', async () => {
					const target = targetWithOpening();
					const result = await rollAttack('reach');

					expect(DamageRoll).toHaveBeenCalledWith(
						'1d8',
						expect.anything(),
						expect.objectContaining({ primaryDieModifier: 1 }),
					);
					expect(result.primaryDieBonuses).toEqual([
						{ label: 'Create an Opening', value: 1, itemUuid: '' },
					]);
					expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();

					await manager.applyDeferredPoolNodes(new UseReceipt(null));
					expect(target.deleteEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', ['opening']);
				});

				describe('a kept amount', () => {
					function holdKept() {
						const deleteEmbeddedDocuments = vi.fn(async () => []);
						const holder = {
							effects: [
								heldRollEffect('kept', 'Rampage', {
									heldKind: 'wholeAmount',
									value: 13,
									whichRoll: 'holderAttacks',
								}),
							],
							isOwner: true,
							deleteEmbeddedDocuments,
						};
						Object.assign(mockActor, holder);
						(globalThis as unknown as Record<string, any>).fromUuidSync = vi.fn(() => mockActor);
						mockItem.system.activation = {
							...mockItem.system.activation,
							effects: [],
							targets: { attackType: 'reach' },
						} as never;
						return deleteEmbeddedDocuments;
					}

					function damageNodeItem() {
						(mockItem.system.activation as { effects: unknown[] }).effects = [
							{ id: 'damage-1', type: 'damage', canCrit: true, canMiss: true, formula: '1d8' },
						];
					}

					it('rolls no die, adds no modifier, and is a hit with no crit', async () => {
						const deleted = holdKept();
						damageNodeItem();
						mockActor.rules = [bonusRule(1)];

						await rollAttack('reach');

						expect(DamageRoll).toHaveBeenCalledWith(
							'13',
							expect.anything(),
							expect.objectContaining({
								fixedAmount: true,
								canCrit: false,
								canMiss: false,
								primaryDieModifier: 0,
								outcomeSources: { keptAmount: ['Rampage'] },
							}),
						);
						await manager.applyDeferredPoolNodes(new UseReceipt(null));
						expect(deleted).toHaveBeenCalledWith('ActiveEffect', ['kept']);
					});

					it('rolls an area attack as normal and ends the amount', async () => {
						const deleted = holdKept();
						damageNodeItem();
						const activation = (mockItem.system as { activation: Record<string, unknown> })
							.activation;
						activation.acquireTargetsFromTemplate = true;
						activation.template = { shape: 'circle' };
						dialogState.result = { rollMode: 0 };

						mockItem.system.activation = {
							...mockItem.system.activation,
							effects: [
								{ id: 'damage-1', type: 'damage', canCrit: true, canMiss: true, formula: '1d8' },
							],
							targets: { attackType: 'range' },
						};
						manager = new ItemActivationManager(
							mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
							{},
						);
						mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects);
						vi.mocked(DamageRoll).mockImplementation(
							createMockConstructorImplementation({
								evaluate: vi.fn().mockResolvedValue(undefined),
								toJSON: vi.fn().mockReturnValue({ total: 4 }),
								primaryDie: { faces: 8 },
							}),
						);
						await manager.getData();

						expect(vi.mocked(DamageRoll).mock.calls.at(-1)?.[0]).toBe('1d8');
						await manager.applyDeferredPoolNodes(new UseReceipt(null));
						expect(deleted).toHaveBeenCalledWith('ActiveEffect', ['kept']);
					});

					it('uses no damage multiplier with the amount', async () => {
						holdKept();
						damageNodeItem();
						Object.assign(mockItem, {
							rules: new Map([['0', { type: 'damageMultiplier', multiplier: 2, label: 'x' }]]),
						});

						await rollAttack('reach');

						expect(
							mockReconstructEffectsTree.mock.calls.at(-1)?.[0]?.[0]?.damageMultiplier,
						).toBeUndefined();
						delete (mockItem as { rules?: unknown }).rules;
					});

					it('rolls as normal and ends the amount when the tick is off', async () => {
						const deleted = holdKept();
						damageNodeItem();
						dialogState.result = { rollMode: 0, keptAmount: false };

						mockItem.system.activation = {
							...mockItem.system.activation,
							effects: [
								{ id: 'damage-1', type: 'damage', canCrit: true, canMiss: true, formula: '1d8' },
							],
							targets: { attackType: 'reach' },
						};
						manager = new ItemActivationManager(
							mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
							{},
						);
						mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects);
						vi.mocked(DamageRoll).mockImplementation(
							createMockConstructorImplementation({
								evaluate: vi.fn().mockResolvedValue(undefined),
								toJSON: vi.fn().mockReturnValue({ total: 4 }),
								primaryDie: { faces: 8 },
							}),
						);
						await manager.getData();

						expect(vi.mocked(DamageRoll).mock.calls.at(-1)?.[0]).not.toBe('13');
						await manager.applyDeferredPoolNodes(new UseReceipt(null));
						expect(deleted).toHaveBeenCalledWith('ActiveEffect', ['kept']);
					});
				});

				describe('ignore all disadvantage', () => {
					async function rollWith(options: object, rollMode: number) {
						mockItem.system.activation = {
							...mockItem.system.activation,
							effects: [{ id: 'd', type: 'damage', canCrit: true, canMiss: true, formula: '1d8' }],
							targets: { attackType: 'range' },
						};
						manager = new ItemActivationManager(
							mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
							{ fastForward: true, rollMode, ...options },
						);
						mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects);
						vi.mocked(DamageRoll).mockImplementation(
							createMockConstructorImplementation({
								evaluate: vi.fn().mockResolvedValue(undefined),
								toJSON: vi.fn().mockReturnValue({ total: 4 }),
								primaryDie: { faces: 8 },
							}),
						);
						await manager.getData();
						return vi.mocked(DamageRoll).mock.calls.at(-1)?.[2] as Record<string, any>;
					}

					it('takes out disadvantage from the roll mode', async () => {
						const options = await rollWith({ ignoreDisadvantage: true }, -2);
						expect(options.rollMode).toBe(0);
					});

					it('keeps advantage', async () => {
						const options = await rollWith({ ignoreDisadvantage: true }, 1);
						expect(options.rollMode).toBe(1);
					});

					it('takes out each source of disadvantage, and keeps the others', async () => {
						const options = await rollWith(
							{ ignoreDisadvantage: true, rollModeSources: [1, -1, -1] },
							0,
						);
						expect(options.rollModeSources).toEqual([1]);
					});

					it('leaves disadvantage alone with no reason to take it out', async () => {
						const options = await rollWith({}, -1);
						expect(options.rollMode).toBe(-1);
					});

					it('makes the attack unable to miss, and names why', async () => {
						const options = await rollWith({ grantedCannotMiss: 'I INSIST' }, 0);
						expect(options.canMiss).toBe(false);
						expect(options.outcomeSources).toEqual({
							cannotMiss: ['I INSIST'],
							grantedCast: ['I INSIST'],
						});
					});

					it('makes the attack a crit, and names why', async () => {
						const options = await rollWith({ grantedCrit: 'Final Takedown' }, 0);
						expect(options.forcedCrit).toBe('always');
						expect(options.outcomeSources?.forcedCrit).toEqual(['Final Takedown']);
					});
				});

				describe('with Feature Effects off', () => {
					const gameGlobal = globalThis as unknown as { game: { settings?: unknown } };
					let realSettings: unknown;

					beforeEach(() => {
						realSettings = gameGlobal.game.settings;
						gameGlobal.game.settings = {
							get: (_namespace: string, key: string) => key !== 'automation.applyRuleEffects',
						};
					});

					afterEach(() => {
						gameGlobal.game.settings = realSettings;
						dialogState.result = undefined;
					});

					async function rollThroughWindow(
						result: Record<string, unknown>,
						activation: Record<string, unknown> = { targets: { attackType: 'reach' } },
					) {
						dialogState.result = { rollMode: 0, ...result };
						mockItem.system.activation = {
							...mockItem.system.activation,
							effects: [
								{ id: 'damage-1', type: 'damage', canCrit: true, canMiss: true, formula: '1d8' },
							],
							...activation,
						};
						manager = new ItemActivationManager(
							mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
							{},
						);
						mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects);
						vi.mocked(DamageRoll).mockImplementation(
							createMockConstructorImplementation({
								evaluate: vi.fn().mockResolvedValue(undefined),
								toJSON: vi.fn().mockReturnValue({ total: 4 }),
								primaryDie: { faces: 8 },
							}),
						);
						await manager.getData();
						await manager.applyDeferredPoolNodes(new UseReceipt(null));
						return vi.mocked(DamageRoll).mock.calls.at(-1) as unknown[];
					}

					it('uses and spends a change the player ticked', async () => {
						const target = targetWithOpening();

						const [, , options] = await rollThroughWindow({
							heldChosen: ['Actor.ogre.opening.opening-rule'],
						});

						expect(options).toEqual(expect.objectContaining({ primaryDieModifier: 1 }));
						expect(target.deleteEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', [
							'opening',
						]);
					});

					it('neither uses nor spends a change the player left unticked', async () => {
						const target = targetWithOpening();

						const [, , options] = await rollThroughWindow({ heldChosen: [] });

						expect(options).toEqual(expect.objectContaining({ primaryDieModifier: 0 }));
						expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();
					});

					it('uses no change with no window', async () => {
						const target = targetWithOpening();

						await rollAttack('reach');
						await manager.applyDeferredPoolNodes(new UseReceipt(null));

						expect(DamageRoll).toHaveBeenCalledWith(
							'1d8',
							expect.anything(),
							expect.objectContaining({ primaryDieModifier: 0 }),
						);
						expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();
					});

					function holdKept() {
						const deleteEmbeddedDocuments = vi.fn(async () => []);
						Object.assign(mockActor, {
							effects: [
								heldRollEffect('kept', 'Rampage', {
									heldKind: 'wholeAmount',
									value: 13,
									whichRoll: 'holderAttacks',
								}),
							],
							isOwner: true,
							deleteEmbeddedDocuments,
						});
						(globalThis as unknown as Record<string, any>).fromUuidSync = vi.fn(() => mockActor);
						(mockItem.system.activation as { effects: unknown[] }).effects = [
							{ id: 'damage-1', type: 'damage', canCrit: true, canMiss: true, formula: '1d8' },
						];
						return deleteEmbeddedDocuments;
					}

					it('rolls and keeps a kept amount that is not ticked', async () => {
						const deleted = holdKept();

						const [formula] = await rollThroughWindow({});

						expect(formula).toBe('1d8');
						expect(deleted).not.toHaveBeenCalled();
					});

					it('uses and ends a kept amount that is ticked', async () => {
						const deleted = holdKept();

						const [formula] = await rollThroughWindow({ keptAmount: true });

						expect(formula).toBe('13');
						expect(deleted).toHaveBeenCalledWith('ActiveEffect', ['kept']);
					});

					it('ends a kept amount on an area attack only when its line is ticked', async () => {
						const deleted = holdKept();
						const activation = (mockItem.system as { activation: Record<string, unknown> })
							.activation;
						activation.acquireTargetsFromTemplate = true;
						activation.template = { shape: 'circle' };
						const area = { targets: { attackType: 'range' } };

						await rollThroughWindow({ heldChosen: [] }, area);
						expect(deleted).not.toHaveBeenCalled();

						await rollThroughWindow({ heldChosen: ['actor-uuid-123.kept.kept-rule'] }, area);
						expect(deleted).toHaveBeenCalledWith('ActiveEffect', ['kept']);
					});
				});

				it('spends nothing when the roll has no Primary Die', async () => {
					const target = targetWithOpening();
					await rollAttack('reach', null);
					await manager.applyDeferredPoolNodes(new UseReceipt(null));
					expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();
				});

				it('adds nothing to an area attack, and spends nothing', async () => {
					const target = targetWithOpening();
					mockItem.system = {
						activation: {
							effects: [],
							acquireTargetsFromTemplate: true,
							template: { shape: 'circle' },
						},
					};
					await rollAttack('range');
					await manager.applyDeferredPoolNodes(new UseReceipt(null));

					expect(DamageRoll).toHaveBeenCalledWith(
						'1d8',
						expect.anything(),
						expect.objectContaining({ primaryDieModifier: 0 }),
					);
					expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();
				});
			});

			describe('a damage multiplier tick', () => {
				const withMultiplierRule = () =>
					Object.assign(mockItem, {
						rules: new Map([['0', { type: 'damageMultiplier', multiplier: 2, label: 'x' }]]),
					});

				afterEach(() => {
					delete (mockItem as { rules?: unknown }).rules;
					dialogState.result = undefined;
				});

				it('marks nothing with no window, as the tick starts off', async () => {
					withMultiplierRule();
					await rollAttack('range');
					expect(
						mockReconstructEffectsTree.mock.calls.at(-1)?.[0]?.[0]?.damageMultiplier,
					).toBeUndefined();
				});

				it('marks the damage node when the tick is on', async () => {
					withMultiplierRule();
					dialogState.result = { rollMode: 0, damageMultiplier: true };
					mockItem.system.activation = {
						...mockItem.system.activation,
						effects: [
							{ id: 'damage-1', type: 'damage', canCrit: true, canMiss: true, formula: '1d8' },
						],
						targets: { attackType: 'range' },
					};
					manager = new ItemActivationManager(
						mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
						{},
					);
					mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects);
					vi.mocked(DamageRoll).mockImplementation(
						createMockConstructorImplementation({
							evaluate: vi.fn().mockResolvedValue(undefined),
							toJSON: vi.fn().mockReturnValue({ total: 4 }),
							primaryDie: { faces: 8 },
						}),
					);
					await manager.getData();
					expect(mockReconstructEffectsTree.mock.calls.at(-1)?.[0]?.[0]?.damageMultiplier).toBe(2);
				});

				it('marks nothing with no rule', async () => {
					await rollAttack('range');
					expect(
						mockReconstructEffectsTree.mock.calls.at(-1)?.[0]?.[0]?.damageMultiplier,
					).toBeUndefined();
				});
			});

			it('gives nothing to a ranged attack from a melee bonus', async () => {
				mockActor.rules = [bonusRule(1)];
				const result = await rollAttack('range');
				expect(DamageRoll).toHaveBeenCalledWith(
					'1d8',
					expect.anything(),
					expect.objectContaining({ primaryDieModifier: 0 }),
				);
				expect(result.primaryDieBonuses).toEqual([]);
			});

			it('gives a bonus for any attack to an attack with no attack type', async () => {
				mockActor.rules = [bonusRule(2, 'Any Attack', 'any'), bonusRule(1)];
				const result = await rollAttack('');
				expect(DamageRoll).toHaveBeenCalledWith(
					'1d8',
					expect.anything(),
					expect.objectContaining({ primaryDieModifier: 2 }),
				);
				expect(result.primaryDieBonuses).toEqual([
					{ label: 'Any Attack', value: 2, itemUuid: 'Item.Any Attack' },
				]);
			});

			it('lists no bonus when the roll has no Primary Die', async () => {
				mockActor.rules = [bonusRule(2, 'Any Attack', 'any')];
				const result = await rollAttack('', null);
				expect(result.primaryDieBonuses).toEqual([]);
			});

			it('gives nothing to an area attack', async () => {
				mockActor.rules = [bonusRule(1)];
				mockItem.system = {
					activation: {
						effects: [],
						acquireTargetsFromTemplate: true,
						template: { shape: 'circle' },
					},
				};
				const result = await rollAttack('reach');
				expect(DamageRoll).toHaveBeenCalledWith(
					'1d8',
					expect.anything(),
					expect.objectContaining({ primaryDieModifier: 0 }),
				);
				expect(result.primaryDieBonuses).toEqual([]);
			});
		});

		it.each([
			['npc', 'monsterFeature', '1d6 + 5'],
			['minion', 'monsterFeature', '1d6 + 5'],
			['soloMonster', 'monsterFeature', '1d6 + 5'],
			['character', 'monsterFeature', '1d6 + 5'],
			['npc', 'object', '1d6 + 5'],
			['character', 'object', '1d6'],
			['character', 'feature', '1d6'],
		])(
			'a melee bonus on a %s attack with a %s and no attack type gives %s',
			async (user, itemType, formula) => {
				mockActor.type = user;
				(mockActor.system as Record<string, unknown>).damageBonuses = [
					{ value: 5, damageType: 'piercing', delivery: 'melee', source: 'weapon' },
				];
				mockItem.type = itemType;
				const damageNode = {
					id: 'damage-1',
					type: 'damage',
					damageType: 'piercing',
					formula: '1d6',
					canCrit: true,
					canMiss: true,
					parentContext: null,
					parentNode: null,
				} as EffectNode;
				mockItem.system.activation = {
					...mockItem.system.activation,
					effects: [damageNode],
					targets: { attackType: '' },
				};
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true },
				);
				mockReconstructEffectsTree.mockReturnValue([damageNode]);
				const mockRoll = {
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn().mockReturnValue({ total: 5 }),
				};
				vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

				await manager.getData();

				expect(DamageRoll).toHaveBeenCalledWith(formula, expect.anything(), expect.anything());
			},
		);

		it('records each damage bonus as a named part on the roll options', async () => {
			mockActor.type = 'npc';
			(mockActor.system as Record<string, unknown>).damageBonuses = [
				{
					value: 5,
					formula: null,
					damageType: '',
					delivery: 'melee',
					source: 'weapon',
					label: 'Rage',
					itemUuid: 'Item.rage',
				},
				{
					value: null,
					formula: '1d4',
					damageType: '',
					delivery: 'any',
					source: 'any',
					label: 'Hex',
					itemUuid: 'Item.hex',
				},
			];
			mockItem.type = 'monsterFeature';
			const damageNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'piercing',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;
			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [damageNode],
				targets: { attackType: 'reach' },
			};
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);
			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 5 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6 + 5 + 1d4',
				expect.anything(),
				expect.objectContaining({
					damageParts: [
						{ label: 'Rage', itemUuid: 'Item.rage', amount: 5 },
						{ label: 'Hex', itemUuid: 'Item.hex', formula: '1d4' },
					],
				}),
			);
		});

		it('should not apply melee weapon bonus to ranged weapon attacks', async () => {
			(mockActor.system as Record<string, unknown>).damageBonuses = [
				{ value: 5, damageType: 'bludgeoning', delivery: 'melee', source: 'weapon' },
			];
			mockItem.type = 'object';

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'piercing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [damageNode],
				targets: { attackType: 'range' },
			};
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 5 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith('1d8', expect.anything(), expect.anything());
		});

		it('should apply spell bonus to spell attacks but not weapon attacks', async () => {
			(mockActor.system as Record<string, unknown>).damageBonuses = [
				{ value: 3, damageType: '', delivery: 'any', source: 'spell' },
			];

			// Spell item with ranged delivery
			mockItem.type = 'spell';

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '2d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [damageNode],
				targets: { attackType: 'range' },
			};
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 10 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith('2d6 + 3', expect.anything(), expect.anything());
		});

		it('should apply spell bonus to melee spell (delivery=melee, source=spell)', async () => {
			(mockActor.system as Record<string, unknown>).damageBonuses = [
				{ value: 3, damageType: '', delivery: 'any', source: 'spell' },
				{ value: 5, damageType: '', delivery: 'melee', source: 'weapon' },
			];
			mockItem.type = 'spell';

			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'necrotic',
				formula: '2d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [damageNode],
				targets: { attackType: 'reach' },
			};
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 12 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			// Spell bonus (+3) should apply, melee weapon bonus (+5) should NOT
			expect(DamageRoll).toHaveBeenCalledWith('2d8 + 3', expect.anything(), expect.anything());
		});

		it('should filter by damageType — lightning bonus only applies to lightning damage', async () => {
			(mockActor.system as Record<string, unknown>).damageBonuses = [
				{ value: 4, damageType: 'lightning', delivery: 'any', source: 'spell' },
			];
			mockItem.type = 'spell';

			const fireNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '2d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [fireNode],
				targets: { attackType: 'range' },
			};
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([fireNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 7 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			// Lightning bonus should NOT apply to fire damage
			expect(DamageRoll).toHaveBeenCalledWith('2d6', expect.anything(), expect.anything());
		});
	});

	describe('targets', () => {
		const globals = globalThis as unknown as { game: { user: { targets: unknown[] } } };

		afterEach(() => {
			globals.game.user.targets = [];
		});

		it('are what the user targets on a normal use', async () => {
			const goblin = { document: { uuid: 'Token.goblin' } };
			globals.game.user.targets = [goblin];
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);

			expect((await manager.choose())?.targets).toEqual([goblin]);
		});

		describe('named by a free use', () => {
			const free = { of: ['uses'], reason: { key: 'Reaction' }, aimed: true };
			const goblinActor = { name: 'Goblin' };

			function useAt(token: object | null) {
				const document = { uuid: 'Scene.far.Token.goblin', actor: goblinActor, object: token };
				(globalThis as Record<string, unknown>).fromUuidSync = (uuid: string) =>
					uuid === document.uuid ? document : null;
				globals.game.user.targets = [{ document: { uuid: 'Token.ally' } }];
				return new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ free: { ...free, targets: ['Scene.far.Token.goblin'] } } as never,
				);
			}

			const savedFromUuidSync = (globalThis as Record<string, unknown>).fromUuidSync;

			afterEach(() => {
				(globalThis as Record<string, unknown>).fromUuidSync = savedFromUuidSync;
			});

			it('are the named tokens, not the user targets', async () => {
				const placed = { document: { uuid: 'Scene.far.Token.goblin' }, actor: goblinActor };

				expect((await useAt(placed).choose())?.targets).toEqual([placed]);
			});

			it('are found also on a scene that the user does not view', async () => {
				const [target] = (await useAt(null).choose())?.targets ?? [];

				expect(target?.document.uuid).toBe('Scene.far.Token.goblin');
				expect(target?.actor).toBe(goblinActor);
			});
		});

		async function critWithTwoTargets(options: ItemActivationManager.ActivationOptions) {
			globals.game.user.targets = [
				{ document: { uuid: 'Token.goblin' } },
				{ document: { uuid: 'Token.kobold' } },
			];
			const damageNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '1d8',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;
			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				options,
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);
			vi.mocked(DamageRoll).mockImplementation(
				createMockConstructorImplementation({
					evaluate: vi.fn().mockResolvedValue(undefined),
					toJSON: vi.fn().mockReturnValue({ total: 6 }),
				}),
			);

			const chosen = await manager.choose();
			const { activation } = await manager.getData();

			return { canCrit: vi.mocked(DamageRoll).mock.calls.at(-1)?.[2]?.canCrit, chosen, activation };
		}

		it('make a normal use with two targets a Multi-target Attack, which cannot crit', async () => {
			expect((await critWithTwoTargets({ fastForward: true })).canCrit).toBe(false);
		});

		it('share one attack when the use lets them, which can crit and miss, and the card says so', async () => {
			const { canCrit, activation } = await critWithTwoTargets({
				fastForward: true,
				sharedTargets: 2,
			});

			expect(canCrit).toBe(true);
			expect(vi.mocked(DamageRoll).mock.calls.at(-1)?.[2]).toMatchObject({ canMiss: true });
			expect(vi.mocked(DamageRoll).mock.calls.at(-1)?.[2]).not.toHaveProperty('multiTarget');
			expect(activation.targets).toMatchObject({ singleTargetAttack: true });
		});

		it('are none on a free use, so the user targets do not make it a Multi-target Attack', async () => {
			const { canCrit, chosen } = await critWithTwoTargets({
				fastForward: true,
				free: { of: [], reason: { key: 'For free' } },
			});

			expect(chosen?.targets).toEqual([]);
			expect(canCrit).toBe(true);
		});
	});

	describe('Edge cases', () => {
		it('should handle effects with no roll types (condition, note, etc.)', async () => {
			const conditionNode: EffectNode = {
				id: 'condition-1',
				type: 'applyEffect',
				effectId: 'poisoned',
				recipient: 'targets',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [conditionNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([conditionNode]);

			const result = await manager.getData();

			expect(result.rolls).toEqual([]);
			expect(DamageRoll).not.toHaveBeenCalled();
			expect(MockRoll).not.toHaveBeenCalled();
		});

		it('should handle damage node without canCrit and canMiss properties', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			// Use real flattenEffectsTree - no need to mock it
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'1d6',
				{ level: 1, strength: 10, spent: 0 },
				{
					canCrit: true,
					canMiss: true,
					rollMode: 0,
					primaryDieValue: 0,
					primaryDieModifier: 0,
					isVicious: false,
				},
			);
		});
	});

	describe('Dialog routing', () => {
		beforeEach(() => {
			dialogState.result = undefined;
			keyPressStore.set({ ctrl: false, shift: false, alt: false });
		});

		/**
		 * A Roll stub that also answers `evaluateSync`, which is how the charge
		 * system resolves a consumer's cost formula while the dialog is routed.
		 */
		function stubRolls(total: number) {
			const roll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				evaluateSync: vi.fn(() => ({ total })),
				toJSON: vi.fn().mockReturnValue({ total }),
			};
			MockRoll.mockImplementation(() => roll as never);
			return roll;
		}

		/**
		 * stubRolls answers every formula with one total, which would make a pool's
		 * max indistinguishable from a consumer's cost. Resolve each numeric formula
		 * to itself instead.
		 */
		function stubRollsByFormula() {
			MockRoll.mockImplementation((formula: unknown) => {
				const total = Number.parseInt(String(formula), 10);
				return {
					evaluate: vi.fn().mockResolvedValue(undefined),
					evaluateSync: vi.fn(() => ({ total })),
					toJSON: vi.fn().mockReturnValue({ total }),
				} as never;
			});
		}

		/** Gives the mock item a pool and a consumer that spends a chosen amount of it. */
		function makeItemSpendVariableCharges() {
			mockItem.id = 'item-1';
			mockItem.flags = {};
			mockItem.rules = new Map<string, Record<string, unknown>>([
				[
					'0',
					{
						type: 'chargePool',
						id: 'pool-rule',
						identifier: 'focus',
						scope: 'item',
						max: '10',
						initial: 'max',
					},
				],
				[
					'1',
					{
						type: 'chargeConsumer',
						id: 'consumer-rule',
						poolIdentifier: 'focus',
						poolScope: 'item',
						costMode: 'variable',
						cost: '1',
						maxCost: '',
					},
				],
			]);
			mockActor.type = 'character';
			mockActor.flags = {};
			mockActor.system.levelUpHistory = [];
			mockActor.items = {
				contents: [mockItem],
				get: (id: string) => (mockItem.id === id ? mockItem : undefined),
			};
			// The real persist path writes the pool back through the item, so the
			// fixture needs a document update that later reads can see.
			mockItem.update = vi.fn(async (changes: Record<string, unknown>) => {
				for (const [path, value] of Object.entries(changes)) {
					foundry.utils.setProperty(mockItem, path, value);
				}
			});
		}

		/** Dice-pool writes the fixture has seen, so ordering can be asserted. */
		function dicePoolWrites(): unknown[] {
			return (mockItem.update?.mock.calls ?? []).filter((call: unknown[]) =>
				Object.hasOwn(call[0] as object, DicePoolRuleConfig.flagPath),
			);
		}

		/** Faces left in the item-scoped `fury` dice pool, read back off the fixture. */
		function readFuryFaces(): number[] | undefined {
			const pools = foundry.utils.getProperty(mockItem, DicePoolRuleConfig.flagPath) as
				| Record<string, { faces?: number[] }>
				| undefined;
			return pools?.fury?.faces;
		}

		/** Current charges of an item-scoped charge pool, read back off the fixture. */
		function readChargePool(identifier: string): number | undefined {
			const pools = foundry.utils.getProperty(mockItem, ChargePoolRuleConfig.flagPath) as
				| Record<string, { current?: number }>
				| undefined;
			return pools?.[identifier]?.current;
		}

		const readFocusCharges = () => readChargePool('focus');

		it('should skip the config dialog and complete activation when skipRollDialog is set', async () => {
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '1d8',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 5 }),
			};
			MockRoll.mockImplementation(function (this: unknown) {
				return mockRoll;
			});

			const result = await manager.getData();

			expect(result.activation).not.toBeNull();
			expect(result.rolls).toHaveLength(1);
			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
		});

		it('skips the window for a damage formula choice when the item skips it', async () => {
			Object.assign(mockActor, {
				rules: [
					{
						type: 'damageFormulaChoice',
						id: 'vb-longbow',
						label: 'Versatile Bowmaster',
						itemIdentifier: 'longbow',
						from: '1d8',
						to: '2d4',
					},
				],
			});
			Object.assign(mockItem, { identifier: 'longbow', name: 'Longbow' });
			const damageNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'piercing',
				formula: '1d8+@dexterity',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;
			mockItem.system.activation = { effects: [damageNode], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			await manager.getData();

			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(DamageRoll).toHaveBeenCalledWith(
				'1d8+@dexterity',
				expect.anything(),
				expect.anything(),
			);
		});

		/** A pool and a fixed consumer that may allow a use with no charge. */
		function makeItemSpendACharge(allowFree: boolean) {
			makeItemSpendVariableCharges();
			mockItem.rules?.set('1', {
				type: 'chargeConsumer',
				id: 'consumer-rule',
				poolIdentifier: 'focus',
				poolScope: 'item',
				costMode: 'fixed',
				cost: '1',
				maxCost: '',
				allowFree,
			});
		}

		it('should open the config dialog for an item whose charge cost allows a use with none', async () => {
			dialogState.result = { rollMode: 0, freeUse: true };
			makeItemSpendACharge(true);
			mockItem.system.activation = { effects: [] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);
			stubRollsByFormula();

			const chosen = await manager.choose();
			await manager.getData();

			expect(MockItemActivationConfigDialog).toHaveBeenCalledTimes(1);
			expect(chosen?.freeUse).toBe(true);
		});

		it("puts an unidentified object's unidentified name in the config dialog's title for a player", async () => {
			setUserIsGm(false);
			dialogState.result = { rollMode: 0, freeUse: true };
			makeItemSpendACharge(true);
			Object.assign(mockItem, unidentifiedRing());
			Object.assign(mockItem.system, { activation: { effects: [] } });
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);

			await manager.choose();

			expect((MockItemActivationConfigDialog.mock.calls[0] as unknown[])[2]).toBe(
				'Activate Plain Ring',
			);
		});

		it('tells the config dialog when a rule makes the use free of its use limits', async () => {
			dialogState.result = { rollMode: 0 };
			makeItemSpendACharge(true);
			const open = async (of: ItemActivationManager.FreeOf[]) => {
				MockItemActivationConfigDialog.mockClear();
				mockItem.system.activation = { effects: [] };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ free: { of, reason: { key: 'x' } } },
				);
				mockReconstructEffectsTree.mockReturnValue([]);
				stubRollsByFormula();
				await manager.getData();
				return (MockItemActivationConfigDialog.mock.calls[0] as unknown[])[3] as Record<
					string,
					unknown
				>;
			};

			expect((await open(['uses'])).freeOfUses).toBe(true);
			expect((await open(['mana'])).freeOfUses).toBeUndefined();
		});

		it('should not open the config dialog for an item with no rolls that always spends its charge', async () => {
			dialogState.result = { rollMode: 0, freeUse: true };
			makeItemSpendACharge(false);
			mockItem.system.activation = { effects: [] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);
			stubRollsByFormula();

			const chosen = await manager.choose();
			await manager.getData();

			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(chosen?.freeUse).toBe(false);
		});

		it('should open the config dialog when the item asks for a variable charge spend', async () => {
			// The amount spent is player input with no default, so skipRollDialog
			// cannot suppress the prompt that collects it.
			dialogState.result = { rollMode: 0 };
			makeItemSpendVariableCharges();
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRolls(1);

			await manager.getData();

			expect(MockItemActivationConfigDialog).toHaveBeenCalledTimes(1);
		});

		it('should pass the charges spent in the dialog to effect formulas as @spent', async () => {
			dialogState.result = {
				rollMode: 0,
				consumedVariableCharges: [{ poolId: 'focus', count: 8 }],
			};
			makeItemSpendVariableCharges();
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRolls(8);

			await manager.getData();

			expect(MockRoll).toHaveBeenCalledWith(
				'@spent',
				{ level: 1, strength: 10, spent: 8 },
				undefined,
			);
		});

		it('should hold the charge spend until the caller has spent the costs', async () => {
			// After getData() the caller checks the charges again, with a variable
			// consumer's minimum against what is left in the pool. Spending during
			// getData() would let a full spend fail that check and lose the charges
			// with no card, so the deduction waits for applyDeferredPoolNodes(new UseReceipt(null)).
			dialogState.result = {
				rollMode: 0,
				consumedVariableCharges: [{ poolId: 'focus', count: 10 }],
			};
			makeItemSpendVariableCharges();
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRolls(10);

			await manager.getData();

			expect(readFocusCharges()).toBeUndefined();

			const receipt = new UseReceipt(mockActor as never);
			await manager.applyDeferredPoolNodes(receipt);

			expect(readFocusCharges()).toBe(0);
			expect(receipt.charges).toEqual([
				expect.objectContaining({ previousValue: 10, currentValue: 0, change: -10 }),
			]);
		});

		it('should cap @spent at what the pool actually holds', async () => {
			// The dialog clamps against a snapshot from when it opened, so a pool that
			// moved underneath it could otherwise heal for more than it can pay.
			dialogState.result = {
				rollMode: 0,
				consumedVariableCharges: [{ poolId: 'focus', count: 40 }],
			};
			makeItemSpendVariableCharges();
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRolls(10);

			await manager.getData();

			// The pool's max, not the 40 the dialog claimed.
			expect(MockRoll).toHaveBeenCalledWith(
				'@spent',
				{ level: 1, strength: 10, spent: 10 },
				undefined,
			);
		});

		it('should cap @spent at what a same-pool fixed cost leaves behind', async () => {
			// The fixed cost is not paid yet when the rolls run, so a spend sized
			// against the whole pool would leave the pool short of that cost.
			dialogState.result = {
				rollMode: 0,
				consumedVariableCharges: [{ poolId: 'focus', count: 10 }],
			};
			makeItemSpendVariableCharges();
			mockItem.rules!.set('2', {
				type: 'chargeConsumer',
				id: 'fixed-consumer-rule',
				poolIdentifier: 'focus',
				poolScope: 'item',
				costMode: 'fixed',
				cost: '4',
			});
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRollsByFormula();

			await manager.getData({ chargesOwed: new Map([['focus', 4]]) });

			expect(MockRoll).toHaveBeenCalledWith(
				'@spent',
				{ level: 1, strength: 10, spent: 6 },
				undefined,
			);
		});

		it('should deduct the same number of charges that @spent resolved to', async () => {
			// A pool that moved underneath the open dialog would otherwise be charged
			// the player's choice while the effect resolved for what the pool could
			// still pay.
			dialogState.result = {
				rollMode: 0,
				consumedVariableCharges: [{ poolId: 'focus', count: 6 }],
			};
			makeItemSpendVariableCharges();
			mockItem.rules!.set('0', {
				type: 'chargePool',
				id: 'pool-rule',
				identifier: 'focus',
				scope: 'item',
				max: '5',
				initial: 'max',
			});
			mockItem.rules!.set('2', {
				type: 'chargeConsumer',
				id: 'fixed-consumer-rule',
				poolIdentifier: 'focus',
				poolScope: 'item',
				costMode: 'fixed',
				cost: '4',
			});
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRollsByFormula();

			await manager.getData({ chargesOwed: new Map([['focus', 4]]) });
			await manager.applyDeferredPoolNodes(new UseReceipt(null));

			// 5 charges less the fixed cost of 4 leaves 1 to spend, not the 6 asked for.
			expect(MockRoll).toHaveBeenCalledWith(
				'@spent',
				{ level: 1, strength: 10, spent: 1 },
				undefined,
			);
			expect(readFocusCharges()).toBe(4);
		});

		it("should cap @spent per pool, not against the pools' combined headroom", async () => {
			// Two variable consumers on two pools: spare charges in one must not pay
			// for an overspend in the other.
			dialogState.result = {
				rollMode: 0,
				consumedVariableCharges: [
					{ poolId: 'focus', count: 6 },
					{ poolId: 'vigor', count: 8 },
				],
			};
			makeItemSpendVariableCharges();
			mockItem.rules!.set('0', {
				type: 'chargePool',
				id: 'pool-rule',
				identifier: 'focus',
				scope: 'item',
				max: '3',
				initial: 'max',
			});
			mockItem.rules!.set('2', {
				type: 'chargePool',
				id: 'vigor-pool-rule',
				identifier: 'vigor',
				scope: 'item',
				max: '10',
				initial: 'max',
			});
			mockItem.rules!.set('3', {
				type: 'chargeConsumer',
				id: 'vigor-consumer-rule',
				poolIdentifier: 'vigor',
				poolScope: 'item',
				costMode: 'variable',
				cost: '1',
				maxCost: '',
			});
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRollsByFormula();

			await manager.getData();
			await manager.applyDeferredPoolNodes(new UseReceipt(null));

			// 3 from focus and 8 from vigor, not the 14 the dialog named.
			expect(MockRoll).toHaveBeenCalledWith(
				'@spent',
				{ level: 1, strength: 10, spent: 11 },
				undefined,
			);
			expect(readFocusCharges()).toBe(0);
			expect(readChargePool('vigor')).toBe(2);
		});

		it('should reserve a rollable charge spend taken from the same pool', async () => {
			// Both come out of one pool in the same activation, so the variable
			// spend can only have what the rollable one leaves.
			dialogState.result = {
				rollMode: 0,
				consumedChargePools: [{ poolId: 'focus', count: 2 }],
				consumedVariableCharges: [{ poolId: 'focus', count: 10 }],
			};
			makeItemSpendVariableCharges();
			mockItem.rules!.set('0', {
				type: 'chargePool',
				id: 'pool-rule',
				identifier: 'focus',
				scope: 'item',
				max: '5',
				initial: 'max',
			});
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '@spent',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);
			stubRollsByFormula();

			await manager.getData();
			await manager.applyDeferredPoolNodes(new UseReceipt(null));

			expect(MockRoll).toHaveBeenCalledWith(
				'@spent',
				{ level: 1, strength: 10, spent: 3 },
				undefined,
			);
			expect(readFocusCharges()).toBe(0);
		});

		it('should hold spent pool dice until the caller has spent the costs', async () => {
			// Same reason as the charge spend: a cost can still refuse the use, and a
			// refused use must not have eaten the dice.
			makeItemSpendVariableCharges();
			// The rule defines the pool, the stored flag holds the rolled faces; the
			// spend needs both, since the write resolves the pool from the definitions.
			mockItem.rules!.set('2', {
				type: 'dicePool',
				id: 'fury-pool',
				identifier: 'fury',
				label: 'Fury Dice',
				scope: 'item',
				dieSize: 'd6',
				max: '3',
				initial: 'zero',
			});
			foundry.utils.setProperty(mockItem, `${DicePoolRuleConfig.flagPath}.fury`, {
				identifier: 'fury',
				label: 'Fury Dice',
				dieSize: 'd6',
				max: 3,
				faces: [4, 5, 6],
			});
			dialogState.result = {
				rollMode: 0,
				consumedVariableCharges: [{ poolId: 'focus', count: 1 }],
				consumedPoolDice: [{ poolId: 'fury', faceIndex: 1 }],
			};
			mockItem.system.activation = { effects: [] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);

			await manager.getData();

			expect(readFuryFaces(), 'the dice are untouched before the costs').toEqual([4, 5, 6]);
			expect(dicePoolWrites(), 'writes before the costs').toHaveLength(0);

			await manager.applyDeferredPoolNodes(new UseReceipt(null));

			expect(dicePoolWrites(), 'writes after the costs').toHaveLength(1);
		});

		it('should refuse the use when two variable consumers share one pool', async () => {
			// The dialog renders one prompt per pool, so a second variable consumer
			// on the same pool has no amount of its own. Refused before the dialog
			// opens, which is what would otherwise collide.
			makeItemSpendVariableCharges();
			mockItem.rules!.set('2', {
				type: 'chargeConsumer',
				id: 'second-consumer',
				poolIdentifier: 'focus',
				poolScope: 'item',
				costMode: 'variable',
				cost: '1',
				maxCost: '',
			});
			mockItem.system.activation = { effects: [] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);

			const result = await manager.getData();

			expect(result).toEqual({ activation: null, rolls: null });
			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(readFocusCharges()).toBeUndefined();
		});

		it('should refuse the use when the variable spend cannot be offered', async () => {
			// A hidden pool renders no stepper, so the dialog would ask nothing and
			// the activation would resolve `@spent` as 0. Refused before it opens.
			makeItemSpendVariableCharges();
			mockItem.rules!.set('0', {
				type: 'chargePool',
				id: 'pool-rule',
				identifier: 'focus',
				scope: 'item',
				max: '10',
				initial: 'max',
				hidden: true,
			});
			mockItem.system.activation = { effects: [] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);

			const result = await manager.getData();

			expect(result).toEqual({ activation: null, rolls: null });
			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
		});

		it('should leave the pool to the table when spending automation is off', async () => {
			// The prompt still runs: the amount feeds the item's own effect formulas,
			// so suppressing it would heal for nothing rather than hand the GM a count.
			const gameGlobal = globalThis as unknown as { game: { settings?: unknown } };
			const realSettings = gameGlobal.game.settings;
			gameGlobal.game.settings = {
				get: (_namespace: string, key: string) => key !== 'automation.resourceSpending',
			};

			try {
				dialogState.result = {
					rollMode: 0,
					consumedVariableCharges: [{ poolId: 'focus', count: 4 }],
				};
				makeItemSpendVariableCharges();
				const healingNode: EffectNode = {
					id: 'healing-1',
					type: 'healing',
					healingType: 'healing',
					formula: '@spent',
					parentContext: null,
					parentNode: null,
				} as EffectNode;

				mockItem.system.activation = { effects: [healingNode] };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{},
				);
				mockReconstructEffectsTree.mockReturnValue([healingNode]);
				stubRolls(4);

				await manager.getData();
				const receipt = new UseReceipt(mockActor as never);
				await manager.applyDeferredPoolNodes(receipt);

				expect(MockRoll).toHaveBeenCalledWith(
					'@spent',
					{ level: 1, strength: 10, spent: 4 },
					undefined,
				);
				expect(readFocusCharges()).toBeUndefined();
				expect(receipt.charges).toEqual([]);
			} finally {
				gameGlobal.game.settings = realSettings;
			}
		});

		it('should skip the upcast dialog and activate at base tier when skipRollDialog is set on a spell', async () => {
			mockItem.type = 'spell';
			mockItem.system.activation = { effects: [], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);

			const chosen = await manager.choose();
			const result = await manager.getData();

			expect(MockSpellUpcastDialog).not.toHaveBeenCalled();
			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(result.activation).not.toBeNull();
			// No upcast was applied, so the spell activated at its base tier.
			expect(chosen?.upcast).toBeNull();
		});

		it('refuses a mana caster a spell above the unlocked tier even when it does not scale', async () => {
			mockActor.system.resources = {
				mana: { current: 10, max: 10 },
				highestUnlockedSpellTier: 1,
			};
			mockItem.type = 'spell';
			mockItem.system.tier = 3;
			mockItem.system.scaling = { mode: 'none' };
			mockItem.system.activation = { effects: [], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);

			const result = await manager.getData();

			expect(result).toEqual({ activation: null, rolls: null });
			expect(MockSpellUpcastDialog).not.toHaveBeenCalled();
			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(ui.notifications?.warn).toHaveBeenCalledWith(
				'This spell is above your highest unlocked spell tier (1), so you cannot cast it.',
			);
		});

		describe('a free use free of the unlocked tier', () => {
			function castAboveUnlockedTier(of: string[], manaToSpend = 2) {
				mockActor.system.resources = {
					mana: { current: 10, max: 10 },
					highestUnlockedSpellTier: 1,
				};
				mockItem.type = 'spell';
				mockItem.system.tier = 2;
				mockItem.system.scaling = { mode: 'upcast', deltas: [] };
				mockItem.system.activation = { effects: [] };
				dialogState.result = { rollMode: 0, upcast: { manaToSpend } };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ free: { of, reason: { key: 'For free' }, upcast: true } as never },
				);
				mockReconstructEffectsTree.mockReturnValue([]);
				return manager.choose();
			}

			it('casts a spell above the unlocked tier, and the cast window knows it', async () => {
				const chosen = await castAboveUnlockedTier(['mana', 'unlockedTier']);

				expect(chosen).not.toBeNull();
				expect((MockSpellUpcastDialog.mock.calls[0] as unknown[] | undefined)?.[3]).toMatchObject({
					ignoresUnlockedTier: true,
				});
			});

			it('still stops an upcast at the spell tier when the unlocked tier is lower', async () => {
				const chosen = await castAboveUnlockedTier(['mana', 'unlockedTier'], 3);

				expect(chosen).toBeNull();
				expect(ui.notifications?.error).toHaveBeenCalledWith(
					'Cannot spend more mana than your highest unlocked spell tier (2).',
				);
			});

			it('is refused above the unlocked tier on a free use without it', async () => {
				const chosen = await castAboveUnlockedTier(['mana']);

				expect(chosen).toBeNull();
				expect(MockSpellUpcastDialog).not.toHaveBeenCalled();
				expect(ui.notifications?.warn).toHaveBeenCalledWith(
					'This spell is above your highest unlocked spell tier (1), so you cannot cast it.',
				);
			});
		});

		it('lets an actor with no tier ladder cast a tiered spell at its own tier', async () => {
			expect(mockActor.system.resources).toBeUndefined();
			mockItem.type = 'spell';
			mockItem.system.tier = 3;
			mockItem.system.scaling = { mode: 'none' };
			mockItem.system.activation = { effects: [], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([]);

			const chosen = await manager.choose();
			const result = await manager.getData();

			expect(result.activation).not.toBeNull();
			expect(chosen?.upcast).toBeNull();
			expect(ui.notifications?.warn).not.toHaveBeenCalled();
		});

		describe('pinned cast tier', () => {
			function pinCastTier(unlockedTier: number) {
				const pinningClass = {
					type: 'class',
					name: 'Pinning Class',
					actor: mockActor,
					system: {
						activation: { effects: [] },
						spellcasting: { castAtHighestTier: true },
					},
				} as MockItem;
				mockActor.items = { contents: [pinningClass], get: () => pinningClass };
				mockActor.system.resources = {
					mana: { current: 10, max: 10 },
					highestUnlockedSpellTier: unlockedTier,
				};
			}

			it('charges the spell its own tier when it does not scale', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = { mode: 'none' };
				mockItem.system.activation = { effects: [], skipRollDialog: true };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{},
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				const result = await manager.getData();

				expect(result.activation).not.toBeNull();
				expect(chosen?.upcast).toBeNull();
				expect(chosen?.costs.spell).toEqual({ type: 'mana', amount: 1 });
			});

			it('costs no mana on a use a rule gives free of mana, and always free of actions', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = { mode: 'none' };
				mockItem.system.activation = { effects: [], skipRollDialog: true };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true, free: { of: ['mana'], reason: { key: 'For free' } } },
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				await manager.getData();

				expect(chosen?.costs.spell).toEqual({ type: 'none' });
				expect(chosen?.free).toEqual({ of: ['action', 'mana'], reason: { key: 'For free' } });
			});

			it('keeps the host card and the line whose button made the use', async () => {
				const host = { cardId: 'card' };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ free: { of: ['uses'], reason: { key: 'For free' }, host, lineId: 'line1' } },
				);

				expect((await manager.choose())?.free).toMatchObject({ host, lineId: 'line1' });
			});

			it('keeps the Form that the free use spares', async () => {
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ free: { of: ['mana'], reason: { key: 'For free' }, sparesForm: 'owl-form' } },
				);

				expect((await manager.choose())?.free?.sparesForm).toBe('owl-form');
			});

			it('still costs mana on a use free only of its uses', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = { mode: 'none' };
				mockItem.system.activation = { effects: [], skipRollDialog: true };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true, free: { of: ['uses'], reason: { key: 'For free' } } },
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				await manager.getData();

				expect(chosen?.costs.spell).toEqual({ type: 'mana', amount: 1 });
			});

			it('refuses an upcast bought with a flat pool cost when no class pins the tier', async () => {
				const poolClass = {
					type: 'class',
					name: 'Pool Class',
					actor: mockActor,
					flags: {},
					system: {
						activation: { effects: [] },
						spellcasting: { cost: { poolIdentifier: 'stolen-power', amount: '1' } },
					},
				} as MockItem;
				mockActor.items = { contents: [poolClass], get: () => poolClass };
				mockActor.system.resources = {
					mana: { current: 0, max: 0 },
					highestUnlockedSpellTier: 5,
				};
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = { mode: 'upcast', deltas: [] };
				dialogState.result = { rollMode: 0, upcast: { manaToSpend: 3 } };
				mockItem.system.activation = { effects: [] };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{},
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();

				expect(chosen).toBeNull();
				expect(ui.notifications?.error).toHaveBeenCalledWith(
					'Cannot spend more mana than your highest unlocked spell tier (1).',
				);
			});

			it('opens the dialog for a choice-scaled spell even when the sheet skips it', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = {
					mode: 'upcastChoice',
					choices: [
						{ label: 'First', deltas: [] },
						{ label: 'Second', deltas: [] },
					],
				};
				dialogState.result = { rollMode: 0, upcast: { manaToSpend: 5, choiceIndex: 1 } };
				mockItem.system.activation = { effects: [], skipRollDialog: true };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{},
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				const result = await manager.getData();

				expect(MockSpellUpcastDialog).toHaveBeenCalledTimes(1);
				expect(result.activation).not.toBeNull();
				expect(chosen?.upcast?.manaSpent).toBe(5);
				expect(chosen?.upcast?.choiceIndex).toBe(1);
			});

			it('refuses a fast-forwarded cast that would pick an enhancement for the player', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = {
					mode: 'upcastChoice',
					choices: [
						{ label: 'First', deltas: [] },
						{ label: 'Second', deltas: [] },
					],
				};
				mockItem.system.activation = { effects: [] };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true },
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();

				expect(MockSpellUpcastDialog).not.toHaveBeenCalled();
				expect(chosen).toBeNull();
				expect(ui.notifications?.error).toHaveBeenCalledWith(expect.stringContaining('Test Item'));
			});

			it('applies the enhancement a fast-forwarded caller names', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = {
					mode: 'upcastChoice',
					choices: [
						{ label: 'First', deltas: [] },
						{ label: 'Second', deltas: [] },
					],
				};
				mockItem.system.activation = { effects: [] };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true, upcastChoiceIndex: 1 },
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				const result = await manager.getData();

				expect(MockSpellUpcastDialog).not.toHaveBeenCalled();
				expect(result.activation).not.toBeNull();
				expect(chosen?.upcast?.manaSpent).toBe(5);
				expect(chosen?.upcast?.choiceIndex).toBe(1);
				expect(ui.notifications?.error).not.toHaveBeenCalled();
			});

			it('applies the enhancement of an upcast a fast-forwarded caller passes', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = {
					mode: 'upcastChoice',
					choices: [
						{ label: 'First', deltas: [] },
						{ label: 'Second', deltas: [] },
					],
				};
				mockItem.system.activation = { effects: [] };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{ fastForward: true, upcast: { manaToSpend: 5, choiceIndex: 1 } },
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				const result = await manager.getData();

				expect(result.activation).not.toBeNull();
				expect(chosen?.upcast?.choiceIndex).toBe(1);
				expect(ui.notifications?.error).not.toHaveBeenCalled();
			});

			it('still skips the dialog for a choice-scaled spell the pinned tier does not lift', async () => {
				pinCastTier(1);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = { mode: 'upcastChoice', choices: [] };
				mockItem.system.activation = { effects: [], skipRollDialog: true };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{},
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				const result = await manager.getData();

				expect(MockSpellUpcastDialog).not.toHaveBeenCalled();
				expect(result.activation).not.toBeNull();
				expect(chosen?.upcast).toBeNull();
			});

			it('charges the pinned tier when the spell scales to it', async () => {
				pinCastTier(5);
				mockItem.type = 'spell';
				mockItem.system.tier = 1;
				mockItem.system.scaling = { mode: 'upcast', deltas: [] };
				mockItem.system.activation = { effects: [], skipRollDialog: true };
				manager = new ItemActivationManager(
					mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
					{},
				);
				mockReconstructEffectsTree.mockReturnValue([]);

				const chosen = await manager.choose();
				const result = await manager.getData();

				expect(result.activation).not.toBeNull();
				expect(chosen?.upcast?.manaSpent).toBe(5);
				expect(chosen?.costs.spell).toEqual({ type: 'mana', amount: 5 });
			});
		});

		it('should open the config dialog when skipRollDialog is unset and the item has rolls', async () => {
			dialogState.result = { rollMode: 0 };
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			const result = await manager.getData();

			expect(MockItemActivationConfigDialog).toHaveBeenCalledTimes(1);
			expect(result.activation).not.toBeNull();
			expect(result.rolls).toHaveLength(1);
		});

		it('should return null activation and rolls when the config dialog is cancelled', async () => {
			dialogState.result = null;
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const result = await manager.getData();

			expect(MockItemActivationConfigDialog).toHaveBeenCalledTimes(1);
			expect(result).toEqual({ activation: null, rolls: null });
			expect(DamageRoll).not.toHaveBeenCalled();
		});

		it('should open the config dialog when Alt is held and skipRollDialog is set', async () => {
			keyPressStore.set({ ctrl: false, shift: false, alt: true });
			dialogState.result = { rollMode: 0 };
			const healingNode: EffectNode = {
				id: 'healing-1',
				type: 'healing',
				healingType: 'healing',
				formula: '1d8',
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [healingNode], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([healingNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 5 }),
			};
			MockRoll.mockImplementation(function (this: unknown) {
				return mockRoll;
			});

			const result = await manager.getData();

			// Alt inverts the item's dialog default, forcing the dialog open.
			expect(MockItemActivationConfigDialog).toHaveBeenCalledTimes(1);
			expect(result.activation).not.toBeNull();
		});

		it('should skip the config dialog when Alt is held and skipRollDialog is unset', async () => {
			keyPressStore.set({ ctrl: false, shift: false, alt: true });
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 4 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			const result = await manager.getData();

			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(result.activation).not.toBeNull();
			expect(result.rolls).toHaveLength(1);
		});

		it('should prefer fastForward options over skipRollDialog defaults when both are set', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d6',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockItem.system.activation = { effects: [damageNode], skipRollDialog: true };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true, rollFormula: '3d12', rollHidden: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			const mockRoll = {
				evaluate: vi.fn().mockResolvedValue(undefined),
				toJSON: vi.fn().mockReturnValue({ total: 20 }),
			};
			vi.mocked(DamageRoll).mockImplementation(createMockConstructorImplementation(mockRoll));

			const result = await manager.getData();

			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			// The fastForward rollFormula overrides the node formula; the
			// skipRollDialog default dialog data would have used '1d6'.
			expect(DamageRoll).toHaveBeenCalledWith('3d12', expect.anything(), expect.anything());
			// rollHidden only flows through the fastForward dialog data build.
			expect(result.rollHidden).toBe(true);
		});

		it('should give this use its own roll data, over the actor value of the same name', async () => {
			const damageNode: EffectNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: '',
				formula: '@summonerLevel + @checkTotal',
				canCrit: false,
				canMiss: false,
				parentContext: null,
				parentNode: null,
			} as EffectNode;

			mockActor.getRollData = vi.fn(() => ({ level: 12, summonerLevel: 12 }));
			mockItem.system.activation = { effects: [damageNode] };
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true, rollData: { summonerLevel: 7, checkTotal: 15 } },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);
			vi.mocked(DamageRoll).mockImplementation(
				createMockConstructorImplementation(createMockRollInstance()),
			);

			await manager.getData();

			expect(DamageRoll).toHaveBeenCalledWith(
				'@summonerLevel + @checkTotal',
				expect.objectContaining({ level: 12, summonerLevel: 7, checkTotal: 15, spent: 0 }),
				expect.anything(),
			);
		});
	});

	describe('a feature that attacks with a weapon', () => {
		const weapon = (name: string, formula: string, attackType: string, equipped: boolean) => ({
			uuid: `Item.${name}`,
			name,
			type: 'object',
			update: vi.fn(),
			system: {
				objectType: 'weapon',
				equipped,
				activation: {
					targets: { attackType, distance: 8 },
					effects: [{ type: 'damage', formula, damageType: 'piercing' }],
				},
			},
		});
		const globals = globalThis as unknown as Record<string, any>;

		function attackWith(kind: string, weapons: ReturnType<typeof weapon>[], options = {}) {
			(mockActor as unknown as { items: unknown }).items = weapons;
			globals.fromUuidSync = vi.fn((uuid: string) => weapons.find((each) => each.uuid === uuid));
			mockItem.type = 'feature';
			(mockItem.system.activation as Record<string, unknown>).weaponAttack = kind;
			const damageNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'slashing',
				formula: '0',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;
			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [damageNode],
				targets: {},
			} as never;
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				options,
			);
			mockReconstructEffectsTree.mockImplementation((effects: EffectNode[]) => effects);
			return manager.getData();
		}

		afterEach(() => {
			delete globals.fromUuidSync;
			dialogState.result = undefined;
		});

		it('does not start, and says why, when no weapon fits', async () => {
			const result = await attackWith('ranged', [weapon('Dagger', '1d4', 'reach', true)], {
				fastForward: true,
			});

			expect(result).toEqual({ activation: null, rolls: null });
			expect(DamageRoll).not.toHaveBeenCalled();
			expect(ui.notifications?.warn).toHaveBeenCalledWith(
				'Test Item: you have no weapon of this kind.',
			);
		});

		it('does not open the window, and says why, when no weapon fits', async () => {
			dialogState.result = { rollMode: 0 };

			const result = await attackWith('ranged', [weapon('Dagger', '1d4', 'reach', true)]);

			expect(result).toEqual({ activation: null, rolls: null });
			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(ui.notifications?.warn).toHaveBeenCalledWith(
				'Test Item: you have no weapon of this kind.',
			);
		});

		it('skips the window when the item skips it, though the default weapon has a damage formula choice', async () => {
			Object.assign(mockActor, {
				rules: [
					{
						type: 'damageFormulaChoice',
						id: 'vb-longbow',
						label: 'Versatile Bowmaster',
						itemIdentifier: 'longbow',
						from: '1d8',
						to: '2d4',
					},
				],
			});
			const weapons = [weapon('Longbow', '1d8+@dexterity', 'range', true)];
			(mockActor as unknown as { items: unknown }).items = weapons;
			globals.fromUuidSync = vi.fn((uuid: string) => weapons.find((each) => each.uuid === uuid));
			mockItem.type = 'feature';
			(mockItem.system.activation as Record<string, unknown>).weaponAttack = 'ranged';
			const damageNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'piercing',
				formula: '0',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;
			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [damageNode],
				targets: {},
				skipRollDialog: true,
			} as never;
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{},
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);

			await manager.getData();

			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(DamageRoll).toHaveBeenCalledWith(
				'1d8+@dexterity',
				expect.anything(),
				expect.anything(),
			);
		});

		it('does not ask on a fast forward, and rolls the weapon dice', async () => {
			Object.assign(mockActor, {
				rules: [
					{
						type: 'damageFormulaChoice',
						id: 'vb-longbow',
						label: 'Versatile Bowmaster',
						itemIdentifier: 'longbow',
						from: '1d8',
						to: '2d4',
					},
				],
			});

			await attackWith('ranged', [weapon('Longbow', '1d8+@dexterity', 'range', true)], {
				fastForward: true,
			});

			expect(MockItemActivationConfigDialog).not.toHaveBeenCalled();
			expect(DamageRoll).toHaveBeenCalledWith(
				'1d8+@dexterity',
				expect.anything(),
				expect.anything(),
			);
		});

		it('rolls the first equipped weapon on a fast forward', async () => {
			await attackWith(
				'ranged',
				[weapon('Longbow', '1d8', 'range', false), weapon('Shortbow', '1d6', 'range', true)],
				{ fastForward: true },
			);

			expect(DamageRoll).toHaveBeenCalledWith('1d6', expect.anything(), expect.anything());
		});

		it('attacks with a weapon that is not equipped, and leaves it not equipped', async () => {
			const longbow = weapon('Longbow', '1d8', 'range', false);
			dialogState.result = { rollMode: 0, weaponUuid: 'Item.Longbow' };

			await attackWith('ranged', [longbow, weapon('Shortbow', '1d6', 'range', true)]);

			expect(DamageRoll).toHaveBeenCalledWith('1d8', expect.anything(), expect.anything());
			expect(longbow.update).not.toHaveBeenCalled();
			expect(longbow.system.equipped).toBe(false);
		});

		it('tells a card spend rule that the attack is made with a weapon, and a spell is not', async () => {
			const providesCardOffer = vi.fn(() => false);
			Object.assign(mockActor, { rules: [{ type: 'chargeConsumer', providesCardOffer }] });

			await attackWith('ranged', [weapon('Shortbow', '1d6', 'range', true)], {
				fastForward: true,
			});
			expect(providesCardOffer).toHaveBeenLastCalledWith(
				expect.objectContaining({ source: 'weapon', weaponUuid: 'Item.Shortbow' }),
			);

			mockItem.type = 'spell';
			(mockItem.system.activation as Record<string, unknown>).weaponAttack = '';
			const damageNode = {
				id: 'damage-1',
				type: 'damage',
				damageType: 'fire',
				formula: '1d10',
				canCrit: true,
				canMiss: true,
				parentContext: null,
				parentNode: null,
			} as EffectNode;
			mockItem.system.activation = {
				...mockItem.system.activation,
				effects: [damageNode],
				targets: { attackType: 'range' },
			} as never;
			manager = new ItemActivationManager(
				mockItem as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
				{ fastForward: true },
			);
			mockReconstructEffectsTree.mockReturnValue([damageNode]);
			await manager.getData();

			expect(providesCardOffer).toHaveBeenLastCalledWith(
				expect.objectContaining({ source: 'spell' }),
			);
		});

		describe('with an Unarmed Strike', () => {
			beforeEach(() => {
				mockActor.type = 'character';
				Object.assign(mockActor.system, { unarmedDamage: '1d4' });
			});

			it("rolls the hero's unarmed damage at reach 1", async () => {
				const result = await attackWith('unarmed', [], { fastForward: true });

				expect(DamageRoll).toHaveBeenCalledWith('1d4', expect.anything(), expect.anything());
				expect(result.activation?.effects?.[0]).toMatchObject({ damageType: 'bludgeoning' });
				expect(result.activation?.targets).toMatchObject({ attackType: 'reach', distance: 1 });
			});

			it('adds the melee damage bonuses, and not the ranged ones', async () => {
				const bonus = (delivery: string, value: number, formula = '') => ({
					delivery,
					source: 'any',
					damageType: '',
					value,
					formula,
				});
				Object.assign(mockActor.system, {
					damageBonuses: [bonus('melee', 2), bonus('melee', 0, '1d6'), bonus('ranged', 5)],
				});

				await attackWith('unarmed', [], { fastForward: true });

				expect(DamageRoll).toHaveBeenCalledWith(
					'1d4 + 2 + 1d6',
					expect.anything(),
					expect.anything(),
				);
			});

			it('cannot crit without the Unarmed Strike proficiency', async () => {
				await attackWith('unarmed', [], { fastForward: true });

				expect(DamageRoll).toHaveBeenCalledWith(
					'1d4',
					expect.anything(),
					expect.objectContaining({ canCrit: false }),
				);
			});

			it('can crit with the Unarmed Strike proficiency', async () => {
				Object.assign(mockActor.system, { proficiencies: { weapons: ['Unarmed Strike'] } });

				await attackWith('unarmed', [], { fastForward: true });

				expect(DamageRoll).toHaveBeenCalledWith(
					'1d4',
					expect.anything(),
					expect.objectContaining({ canCrit: true }),
				);
			});
		});
	});
});
