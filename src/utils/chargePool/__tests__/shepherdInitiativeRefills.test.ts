import { afterEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { type Json, readItem } from '../../../../tests/fixtures/packContent.js';
import { consumeOnResolvedItemUse } from '../chargePoolConsume.js';
import {
	adjustPool,
	applyEncounterRecovery,
	applyRecoveryToActorIfEligible,
	applyRestRecovery,
	endTemporaryUsesOfLeavers,
	TEMPORARY_USES_COMBAT_FLAG,
} from '../chargePoolRecover.js';
import { ChargePoolRuleConfig } from '../chargePoolRuleConfig.js';

const SHEPHERD = 'packs/classFeatures/core/shepherd';
const FILES = {
	searingLight: `${SHEPHERD}/shepherd-progression/searing-light.json`,
	lightBearer: `${SHEPHERD}/sacred-graces/light-bearer.json`,
	veilwalker: `${SHEPHERD}/shepherd-subclasses/luminary-of-malice/veilwalkers-blessing.json`,
	conduitOfDeath: `${SHEPHERD}/shepherd-subclasses/luminary-of-malice/conduit-of-death.json`,
};

type Pools = Record<string, Json>;
type PoolState = { current: number; temporary?: number };

/** A flag write as Foundry merges it: a key is replaced, a forced deletion removes it. */
function mergePools(existing: Pools, payload: unknown): Pools {
	if (!payload || typeof payload !== 'object') return existing;
	const next = { ...existing };
	for (const [key, value] of Object.entries(payload as Pools)) {
		if (value instanceof foundry.data.operators.ForcedDeletion) delete next[key];
		else next[key] = { ...(next[key] ?? {}), ...value };
	}
	return next;
}

function shepherd(files: string[], stored: { actor?: Pools; item?: Record<string, Pools> } = {}) {
	const actor: Json = {
		uuid: 'Actor.shepherd',
		type: 'character',
		system: { levelUpHistory: [] },
		flags: { nimble: { chargePools: stored.actor ?? {} } },
		getDomain: () => new Set<string>(),
		getRollData: () => ({ will: 3 }),
		getFlag: (scope: string, key: string) => {
			if (scope !== ChargePoolRuleConfig.flagScope) return undefined;
			if (key === ChargePoolRuleConfig.flagKey) return actor.flags.nimble.chargePools;
			return key === TEMPORARY_USES_COMBAT_FLAG ? actor.flags.nimble.combat : undefined;
		},
		update: async (changes: Json) => {
			const combatId = changes[`flags.${SYSTEM_ID}.${TEMPORARY_USES_COMBAT_FLAG}`];
			if (combatId !== undefined) actor.flags.nimble.combat = combatId;
			const payload =
				foundry.utils.getProperty(changes, ChargePoolRuleConfig.flagPath) ??
				changes[ChargePoolRuleConfig.flagPath];
			actor.flags.nimble.chargePools = mergePools(actor.flags.nimble.chargePools, payload);
			return actor;
		},
	};
	const items = files.map((file) => {
		const data = readItem(file);
		const id = data._id as string;
		// The test Roll cannot evaluate `max(@will, 0)`; WIL 3 gives 3.
		const rules = (data.system.rules as Json[]).map((rule) =>
			rule.max === 'max(@will, 0)' ? { ...rule, max: '3' } : { ...rule },
		);
		const item: Json = {
			id,
			name: data.name,
			type: data.type,
			system: data.system,
			actor,
			flags: { nimble: { chargePools: stored.item?.[id] ?? {} } },
			rules: new Map(rules.map((rule, index) => [String(index), rule])),
			update: async (changes: Json) => {
				item.flags.nimble.chargePools = mergePools(
					item.flags.nimble.chargePools,
					changes[ChargePoolRuleConfig.flagPath],
				);
				return item;
			},
		};
		return item;
	});
	actor.items = { contents: items, get: (id: string) => items.find((item) => item.id === id) };
	actor.rules = items.flatMap((item) => [...item.rules.values()]);

	const asActor = actor as unknown as Actor.Implementation;
	const item = (file: string) =>
		items.find((entry) => entry.id === readItem(file)._id) as unknown as Item.Implementation;
	return { actor: asActor, item };
}

const veilwalkerId = readItem(FILES.veilwalker)._id as string;

function searingLight(actor: Actor.Implementation): PoolState {
	return (actor as unknown as Json).flags.nimble.chargePools['actor:searing-light'];
}

function veilwalker(actor: Actor.Implementation): PoolState {
	const item = (actor as unknown as Json).items.get(veilwalkerId);
	return item.flags.nimble.chargePools['veilwalkers-blessing'];
}

const withSearingLight = (current: number) => ({
	actor: {
		'actor:searing-light': {
			identifier: 'searing-light',
			scope: 'actor',
			seeded: true,
			current,
			max: 3,
		},
	},
});

const withVeilwalker = (current: number) => ({
	item: { [veilwalkerId]: { 'veilwalkers-blessing': { current, max: 1 } } },
});

describe('Light Bearer', () => {
	const files = [FILES.searingLight, FILES.lightBearer];

	it('gives 1 temporary Searing Light use when you roll Initiative', async () => {
		const { actor } = shepherd(files, withSearingLight(2));

		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		expect(searingLight(actor)).toMatchObject({ current: 3, temporary: 1 });
	});

	it('spends the temporary use first when you use Searing Light', async () => {
		const { actor, item } = shepherd(files, withSearingLight(2));
		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		await consumeOnResolvedItemUse(item(FILES.searingLight));

		expect(searingLight(actor)).toMatchObject({ current: 2, temporary: 0 });
	});

	it('takes the unspent use away at the end of the encounter', async () => {
		const { actor } = shepherd(files, withSearingLight(2));
		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');
		expect(searingLight(actor).current).toBe(3);

		await applyEncounterRecovery(actor, 'encounterEnd');

		expect(searingLight(actor)).toMatchObject({ current: 2, temporary: 0 });
	});

	it('gives nothing when the Searing Light pool is full', async () => {
		const { actor } = shepherd(files, withSearingLight(3));

		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		expect(searingLight(actor).current).toBe(3);
		expect(searingLight(actor).temporary ?? 0).toBe(0);
	});

	it('gives nothing on Initiative without Light Bearer', async () => {
		const { actor } = shepherd([FILES.searingLight], withSearingLight(2));

		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		expect(searingLight(actor).current).toBe(2);
	});
});

describe("Veilwalker's Blessing", () => {
	it('has 1 use, which comes back on a Safe Rest', async () => {
		const { actor } = shepherd([FILES.veilwalker], withVeilwalker(0));

		await applyRestRecovery(actor, 'safe');

		expect(veilwalker(actor)).toMatchObject({ current: 1, max: 1 });
	});

	it('does not come back on Initiative without Conduit of Death', async () => {
		const { actor } = shepherd([FILES.veilwalker], withVeilwalker(0));

		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		expect(veilwalker(actor).current).toBe(0);
	});
});

describe('Conduit of Death', () => {
	const files = [FILES.veilwalker, FILES.conduitOfDeath];

	it("gives Veilwalker's Blessing back as a temporary use when you roll Initiative", async () => {
		const { actor } = shepherd(files, withVeilwalker(0));

		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		expect(veilwalker(actor)).toMatchObject({ current: 1, temporary: 1 });
	});

	it('spends the temporary use first', async () => {
		const { actor } = shepherd(files, withVeilwalker(0));
		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		await adjustPool(actor, 'veilwalkers-blessing', 'set', 0);

		expect(veilwalker(actor)).toMatchObject({ current: 0, temporary: 0 });
	});

	it('takes the unspent use away at the end of the encounter', async () => {
		const { actor } = shepherd(files, withVeilwalker(0));
		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');
		expect(veilwalker(actor).current).toBe(1);

		await applyEncounterRecovery(actor, 'encounterEnd');

		expect(veilwalker(actor)).toMatchObject({ current: 0, temporary: 0 });
	});

	it("gives nothing when Veilwalker's Blessing is not spent", async () => {
		const { actor } = shepherd(files, withVeilwalker(1));

		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		expect(veilwalker(actor).current).toBe(1);
		expect(veilwalker(actor).temporary ?? 0).toBe(0);
	});
});

describe('Temporary uses of a hero who leaves the tracker', () => {
	const files = [FILES.searingLight, FILES.lightBearer];
	const realGame = game;
	const combatOf = (...actors: Actor.Implementation[]) => ({
		id: 'combat',
		combatants: { contents: actors.map((actor) => ({ actor })) },
	});
	const world = (combat: unknown, ...actors: Actor.Implementation[]) =>
		vi.stubGlobal('game', {
			...realGame,
			combat,
			combats: { contents: [combat] },
			actors: { contents: actors },
			scenes: { contents: [] },
		});
	const flagged = (combatId: string) => {
		const { actor } = shepherd(files, withSearingLight(3));
		Object.assign((actor as unknown as Json).flags.nimble.chargePools['actor:searing-light'], {
			temporary: 1,
		});
		(actor as unknown as Json).flags.nimble.combat = combatId;
		return actor;
	};

	afterEach(() => vi.unstubAllGlobals());

	it('remembers the combat that gave the temporary use', async () => {
		const { actor } = shepherd(files, withSearingLight(2));
		world(combatOf(actor), actor);

		await applyRecoveryToActorIfEligible(actor, 'onInitiativeRolled');

		expect(actor.getFlag(SYSTEM_ID as never, TEMPORARY_USES_COMBAT_FLAG as never)).toBe('combat');
	});

	it('takes the unspent use away when that combat ends', async () => {
		const actor = flagged('combat');
		const combat = combatOf();
		world(combat, actor);

		await endTemporaryUsesOfLeavers(combat as unknown as Combat);

		expect(searingLight(actor)).toMatchObject({ current: 2, temporary: 0 });
	});

	it('keeps the uses another combat gave', async () => {
		const actor = flagged('other combat');
		const combat = combatOf();
		world(combat, actor);

		await endTemporaryUsesOfLeavers(combat as unknown as Combat);

		expect(searingLight(actor)).toMatchObject({ current: 3, temporary: 1 });
	});

	it('leaves a hero still in the tracker to the encounter end refills', async () => {
		const actor = flagged('combat');
		const combat = combatOf(actor);
		world(combat, actor);

		await endTemporaryUsesOfLeavers(combat as unknown as Combat);

		expect(searingLight(actor)).toMatchObject({ current: 3, temporary: 1 });
	});
});
