import type { Mock } from 'vitest';
import { vi } from 'vitest';

export interface HeroStubOptions<Flags extends object> {
	id?: string;
	name?: string;
	flags?: Flags;
	items?: unknown[];
	mana?: number;
	hp?: number;
	temp?: number;
	wounds?: number;
	maxWounds?: number;
	highestUnlockedSpellTier?: number;
	rollData?: () => Record<string, unknown>;
}

/**
 * A character with mana, HP and Wounds, as an item use reads it. `update` writes each changed
 * path onto the stub.
 */
export function heroActorStub<Flags extends object = Record<string, never>>({
	id = 'hero',
	name = 'Hero',
	flags = {} as Flags,
	items = [],
	mana = 0,
	hp = 20,
	temp = 0,
	wounds = 0,
	maxWounds = 6,
	highestUnlockedSpellTier = 3,
	rollData = () => ({}),
}: HeroStubOptions<Flags> = {}) {
	const actor = {
		id,
		uuid: `Actor.${id}`,
		name,
		type: 'character',
		token: null,
		flags,
		rules: [] as unknown[],
		statuses: new Set<string>(),
		effects: [],
		items: { contents: items, get: () => undefined },
		system: {
			resources: { mana: { current: mana, max: 10 }, highestUnlockedSpellTier },
			attributes: {
				hp: { value: hp, max: 20, temp },
				wounds: { value: wounds, max: maxWounds },
			},
		},
		getRollData: rollData,
		getDomain: () => new Set<string>(),
		getActiveTokens: () => [],
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(actor, path, value);
			}
		}),
	};
	return actor;
}

/** The parts of the activation manager's `testDependencies` that a test swaps. */
export interface ActivationDependencies {
	ItemActivationConfigDialog: unknown;
	DamageRoll: unknown;
}

/**
 * Puts the fake roll window and damage roll in `dependencies`, and stubs the globals that posting
 * a card reads. Returns a function that puts back the dependencies and `game.settings`.
 */
export function stubItemActivation(
	dependencies: ActivationDependencies,
	fakes: ActivationDependencies,
): () => void {
	const globals = globalThis as Record<string, any>;
	const saved = {
		settings: globals.game.settings,
		ItemActivationConfigDialog: dependencies.ItemActivationConfigDialog,
		DamageRoll: dependencies.DamageRoll,
	};
	dependencies.ItemActivationConfigDialog = fakes.ItemActivationConfigDialog;
	dependencies.DamageRoll = fakes.DamageRoll;
	(globals.Hooks.call as Mock).mockReturnValue(true);
	globals.ChatMessage.getSpeaker = vi.fn(() => ({}));
	globals.CONST.CHAT_MESSAGE_STYLES = { OTHER: 0 };
	globals.CONFIG.sounds = { dice: 'dice' };
	return () => {
		globals.game.settings = saved.settings;
		dependencies.ItemActivationConfigDialog = saved.ItemActivationConfigDialog;
		dependencies.DamageRoll = saved.DamageRoll;
	};
}
