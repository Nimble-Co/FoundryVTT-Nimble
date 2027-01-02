import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { taggedCreature } from '../../../tests/fixtures/conditionCreature.js';
import { ItemActivationManager, testDependencies } from '../ItemActivationManager.js';

const dialogState = { result: undefined as unknown };

const MockDamageRoll = vi.fn(function DamageRollMock() {
	return {
		evaluate: vi.fn().mockResolvedValue(undefined),
		toJSON: vi.fn().mockReturnValue({ total: 4 }),
		primaryDie: { faces: 6 },
	};
});

const MockDialog = vi.fn(function DialogMock() {
	return {
		render: vi.fn().mockResolvedValue(undefined),
		promise: Promise.resolve(dialogState.result),
	};
});

const ATTACK = {
	id: 'attack',
	type: 'damage',
	damageType: 'radiant',
	formula: '1d6+@will',
	canCrit: true,
	canMiss: true,
	ignoreArmor: true,
	parentContext: null,
	parentNode: null,
} as EffectNode;

const HEAL = {
	id: 'heal',
	type: 'healing',
	healingType: 'healing',
	formula: '1d6+@will',
	parentContext: null,
	parentNode: null,
} as EffectNode;

function shepherd() {
	return {
		...taggedCreature('Wren'),
		token: { uuid: 'Token.wren' },
		getRollData: vi.fn(() => ({ will: 3 })),
		getFlag: vi.fn(() => undefined),
		system: { savingThrows: {} },
	};
}

function lifebindingSpirit(activation: Record<string, unknown> = {}) {
	return {
		type: 'feature',
		name: 'Lifebinding Spirit',
		actor: shepherd(),
		system: {
			activation: {
				chooseOne: true,
				effects: [{ ...ATTACK }, { ...HEAL }],
				targets: { attackType: 'reach' },
				...activation,
			},
		},
	};
}

function use(item: ReturnType<typeof lifebindingSpirit>, options: Record<string, unknown> = {}) {
	const manager = new ItemActivationManager(
		item as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
		options,
	);
	return manager.getData();
}

const errors = () => (ui.notifications?.error as ReturnType<typeof vi.fn>).mock.calls.map(String);

const keptIds = (activation: { effects?: EffectNode[] } | null) =>
	(activation?.effects ?? []).map((node) => node.id);

const choicesOffered = () =>
	(MockDialog.mock.calls.at(-1) as unknown[] | undefined)?.[3] as {
		effectChoices?: { id: string; label: string }[];
	};

describe('ItemActivationManager: an activation that asks for one of its effects', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		dialogState.result = undefined;
		Object.assign(testDependencies, {
			DamageRoll: MockDamageRoll,
			reconstructEffectsTree: (effects: EffectNode[]) => effects,
			ItemActivationConfigDialog: MockDialog,
			SpellUpcastDialog: MockDialog,
		});
	});

	it('refuses a use that skips the window and names no effect', async () => {
		const result = await use(lifebindingSpirit(), { fastForward: true });

		expect(result).toEqual({ activation: null, rolls: null });
		expect(errors().join(' ')).toContain('Lifebinding Spirit asks you to choose an effect.');
		expect(MockDialog).not.toHaveBeenCalled();
	});

	it('opens the window with a choice for each root effect, even when the item skips it', async () => {
		dialogState.result = { rollMode: 0, effectChoice: 'heal' };

		await use(lifebindingSpirit({ skipRollDialog: true }));

		expect(choicesOffered()?.effectChoices).toEqual([
			{ id: 'attack', label: 'Attack: 1d6+@will Radiant' },
			{ id: 'heal', label: 'Heal: 1d6+@will' },
		]);
	});

	it('rolls only the healing when the player picks it', async () => {
		dialogState.result = { rollMode: 0, effectChoice: 'heal' };

		const { activation, rolls } = await use(lifebindingSpirit());

		expect(keptIds(activation)).toEqual(['heal']);
		expect(rolls).toHaveLength(1);
		expect(MockDamageRoll).not.toHaveBeenCalled();
	});

	it('rolls only the attack when the player picks it', async () => {
		dialogState.result = { rollMode: 0, effectChoice: 'attack' };

		const { activation, rolls } = await use(lifebindingSpirit());

		expect(keptIds(activation)).toEqual(['attack']);
		expect(rolls).toHaveLength(1);
		expect(MockDamageRoll).toHaveBeenCalledTimes(1);
	});

	it('rolls the effect a caller names with no window', async () => {
		const { activation } = await use(lifebindingSpirit(), {
			fastForward: true,
			effectChoice: 'attack',
		});

		expect(keptIds(activation)).toEqual(['attack']);
		expect(MockDialog).not.toHaveBeenCalled();
	});

	it('refuses a caller that names an effect the item has not', async () => {
		const result = await use(lifebindingSpirit(), {
			fastForward: true,
			effectChoice: 'nothing',
		});

		expect(result).toEqual({ activation: null, rolls: null });
		expect(errors().join(' ')).toContain('asks you to choose an effect.');
	});

	it('keeps the steps under the effect that was picked', async () => {
		dialogState.result = { rollMode: 0, effectChoice: 'attack' };
		const onHit = {
			id: 'onHit',
			type: 'damageOutcome',
			outcome: 'fullDamage',
			parentContext: 'hit',
			parentNode: 'attack',
		} as EffectNode;
		const item = lifebindingSpirit({ effects: [{ ...ATTACK }, onHit, { ...HEAL }] });

		const { activation } = await use(item);

		expect(keptIds(activation)).toEqual(['attack', 'onHit']);
	});

	it('rolls every effect of an activation that does not ask', async () => {
		const { activation, rolls } = await use(lifebindingSpirit({ chooseOne: false }), {
			fastForward: true,
		});

		expect(keptIds(activation)).toEqual(['attack', 'heal']);
		expect(rolls).toHaveLength(2);
	});
});
