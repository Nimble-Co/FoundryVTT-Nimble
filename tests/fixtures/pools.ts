import { onTestFinished, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { UnusableReason } from '../../src/utils/actorTransformation/unusableReason.js';

/** For this test, a started combat that this client views holds the actor. */
export function inCombat(actor: unknown): void {
	const game = (globalThis as unknown as { game: Record<string, unknown> }).game;
	const saved = game.combat;
	game.combat = {
		id: 'combat',
		started: true,
		round: 1,
		turn: 0,
		combatants: { contents: [{ actor }] },
	};
	onTestFinished(() => {
		game.combat = saved;
	});
}

export interface ChargePoolItemOptions {
	id: string;
	name: string;
	identifier: string;
	current: number;
	max: number;
	/** The key of the rule in the item's rule map. */
	ruleKey?: string;
	/** The rule's own id. Defaults to the identifier. */
	ruleId?: string;
	label?: string;
	recoveries?: unknown[];
	/** Whether `update` writes the new charge count back into the item's flags. */
	writesBack?: boolean;
}

type ChargePools = Record<string, { current: number; max: number }>;

/** An item that holds one item-scoped charge pool rule, with its charges in the flags. */
export function chargePoolItem({
	id,
	name,
	identifier,
	current,
	max,
	ruleKey = 'pool-rule',
	ruleId = identifier,
	label,
	recoveries = [],
	writesBack = false,
}: ChargePoolItemOptions) {
	const pools: ChargePools = { [identifier]: { current, max } };
	const rule = {
		type: 'chargePool',
		disabled: false,
		id: ruleId,
		identifier,
		scope: 'item',
		max: String(max),
		initial: 'max',
		...(label === undefined ? {} : { label }),
		recoveries,
	};
	return {
		id,
		name,
		flags: { [SYSTEM_ID]: { chargePools: pools } } as Record<string, { chargePools: ChargePools }>,
		rules: new Map([[ruleKey, rule]]),
		update: vi.fn(async (changes: Record<string, ChargePools | undefined>) => {
			if (!writesBack) return undefined;
			const next = changes[`flags.${SYSTEM_ID}.chargePools`]?.[identifier];
			if (next) pools[identifier].current = next.current;
			return undefined;
		}),
	};
}

/** An item with these rules, keyed by their place in the list. */
export function ruleItem<Rule>(
	id: string,
	name: string,
	rules: Rule[],
	flags: Record<string, Record<string, unknown>> = {},
): {
	id: string;
	name: string;
	rules: Map<string, Rule>;
	flags: Record<string, Record<string, unknown>>;
	unusable?: UnusableReason | null;
} {
	return {
		id,
		name,
		rules: new Map(rules.map((rule, idx) => [String(idx), rule])),
		flags,
	};
}

export interface PoolActorOptions {
	rollData?: Record<string, unknown>;
	/** Left off the actor when not given. */
	flags?: Record<string, Record<string, unknown>>;
	/** Left off the actor when not given. */
	system?: Record<string, unknown>;
	/** Gives the actor `rules`: every rule of every item, as `NimbleBaseActor#prepareRules` does. */
	withItemRules?: boolean;
}

/** A character that holds `items`, found by id. Its roll data is `rollData`, or a new empty object. */
export function poolActor(
	items: Array<{ id: string; rules?: Map<string, unknown> }>,
	{ rollData, flags, system, withItemRules = false }: PoolActorOptions = {},
) {
	return {
		type: 'character',
		...(system ? { system } : {}),
		items: {
			contents: items,
			get: (id: string) => items.find((item) => item.id === id),
		},
		...(withItemRules ? { rules: items.flatMap((item) => [...(item.rules?.values() ?? [])]) } : {}),
		...(flags ? { flags } : {}),
		getRollData: vi.fn(() => rollData ?? {}),
	};
}

/** Writes each changed path on the document, as an update in Foundry does. */
function writesUpdates(document: object) {
	return vi.fn(async (changes: Record<string, unknown>) => {
		for (const [path, value] of Object.entries(changes)) {
			foundry.utils.setProperty(document, path, value);
		}
	});
}

/** A hero that holds one item with these rules. Updates and flags work on both, as a use needs. */
export function heroWithItem({
	name,
	type,
	rules,
	itemFlags = {},
	rollData,
}: {
	name: string;
	type: string;
	rules: Record<string, unknown>[];
	itemFlags?: Record<string, Record<string, unknown>>;
	rollData?: Record<string, unknown>;
}) {
	const item = { ...ruleItem('item', name, rules, itemFlags), uuid: 'Actor.hero.Item.item', type };
	const flags: Record<string, Record<string, unknown>> = { [SYSTEM_ID]: {} };
	const actor = {
		...poolActor([item], { rollData, flags, system: {}, withItemRules: true }),
		uuid: 'Actor.hero',
		getDomain: () => new Set<string>(),
		getFlag: (scope: string, key: string) => flags[scope]?.[key],
	};
	Object.assign(item, { actor, update: writesUpdates(item) });
	Object.assign(actor, { update: writesUpdates(actor) });
	return { actor: actor as unknown as Actor, item: item as unknown as Item };
}
