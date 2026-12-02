import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type * as ActorModule from '../../../documents/actor/base.svelte.js';
import { Predicate } from '../../../etc/Predicate.js';
import type * as DropModule from '../../../utils/wounds/wouldDropToZero.js';
import type * as RuleModule from '../wouldDropToZero.js';

const COURAGE = 'packs/classFeatures/core/oathsworn/sacred-decree/courage.json';
const GLORIOUS_REPRIEVE =
	'packs/classFeatures/core/oathsworn/oathsworn-subclasses/oath-of-refuge/glorious-reprieve.json';

type PackRule = Record<string, unknown> & { id: string; type: string; predicate: object };
type PackItem = { name: string; system: { rules: PackRule[] } };

const readItem = (file: string) => JSON.parse(readFileSync(resolve(file), 'utf8')) as PackItem;

// tests/setup.ts caches these modules before the mock registers. Load fresh copies that see it.
const distances = new Map<string, number>();
let resolveWouldDropToZero: typeof DropModule.resolveWouldDropToZero;
let WouldDropToZeroRule: typeof RuleModule.WouldDropToZeroRule;
let NimbleBaseActor: typeof ActorModule.NimbleBaseActor;
beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../../../utils/movement/spacesBetween.js', () => ({
		spacesBetween: (a: { id: string }, b: { id: string }) => distances.get(`${a.id}>${b.id}`) ?? 0,
	}));
	({ resolveWouldDropToZero } = await import('../../../utils/wounds/wouldDropToZero.js'));
	({ WouldDropToZeroRule } = await import('../wouldDropToZero.js'));
	({ NimbleBaseActor } = await import('../../../documents/actor/base.svelte.js'));
});

interface Creature {
	uuid: string;
	name: string;
	type: string;
	isToken: true;
	isOwner?: boolean;
	token: TokenDocument;
	rules: unknown[];
	items: { contents: unknown[] };
	getDomain: () => string[];
	getRollData: () => Record<string, unknown>;
}

const scene = { tokens: [] as unknown[] };

function creature(id: string, tags: string[] = []): Creature {
	const actor: Creature = {
		uuid: `Actor.${id}`,
		name: id,
		type: 'character',
		isToken: true,
		token: null as unknown as TokenDocument,
		rules: [],
		items: { contents: [] },
		getDomain: () => tags,
		getRollData: () => ({}),
	};
	actor.token = {
		id,
		disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		hidden: false,
		actor,
		parent: scene,
	} as unknown as TokenDocument;
	scene.tokens.push(actor.token);
	return actor;
}

/** Gives the holder the pack item: its charge pool and its real wouldDropToZero rules. */
function give(holder: Creature, feature: PackItem) {
	const pools: Record<string, { current: number; max: number }> = {};
	const poolRules = feature.system.rules.filter((rule) => rule.type === 'chargePool');
	for (const pool of poolRules) pools[String(pool.identifier)] = { current: 1, max: 1 };
	const item = {
		id: feature.name,
		name: feature.name,
		flags: { [SYSTEM_ID]: { chargePools: pools } },
		rules: new Map(poolRules.map((rule) => [rule.id, rule])),
		update: vi.fn(async (changes: Record<string, Record<string, { current: number }>>) => {
			for (const [key, next] of Object.entries(changes[`flags.${SYSTEM_ID}.chargePools`] ?? {})) {
				if (pools[key]) pools[key].current = next.current;
			}
		}),
	};
	holder.items.contents.push(item);
	addDropRules(holder, feature);
	return { pools, item };
}

/** The item's real wouldDropToZero rules, on the holder. */
function addDropRules(holder: { rules: unknown[] }, feature: PackItem) {
	for (const raw of feature.system.rules.filter((rule) => rule.type === 'wouldDropToZero')) {
		const parent = {
			isEmbedded: true,
			actor: holder,
			name: feature.name,
			uuid: feature.name,
			getDomain: () => new Set<string>(),
		};
		const rule = new WouldDropToZeroRule(
			{ type: 'wouldDropToZero' } as never,
			{ parent, strict: false } as never,
		);
		const { predicate, ...fields } = raw;
		Object.assign(rule, fields);
		Object.defineProperty(rule, 'actor', { get: () => holder, configurable: true });
		Object.defineProperty(rule, 'parentDocument', { get: () => parent, configurable: true });
		Object.defineProperty(rule, 'predicate', {
			get: () => new Predicate(predicate as never),
			configurable: true,
		});
		holder.rules.push(rule);
	}
}

function place(ally: Creature, holder: Creature, spaces: number) {
	distances.set(`${ally.token.id}>${holder.token.id}`, spaces);
}

beforeEach(() => {
	scene.tokens.length = 0;
	distances.clear();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('Courage!', () => {
	const courage = readItem(COURAGE);

	it('is once per encounter, and floors you or an ally in your aura with no click', () => {
		expect(courage.system.rules).toEqual([
			expect.objectContaining({
				type: 'chargePool',
				identifier: 'courage',
				max: '1',
				recoveries: [{ trigger: 'encounterEnd', mode: 'refresh', value: '1' }],
			}),
			...[
				{ watch: 'self', reach: 0, predicate: {} },
				{ watch: 'allies', reach: 4, predicate: {} },
				{ watch: 'allies', reach: 6, predicate: { feature: 'improved-aura' } },
			].map((shape) =>
				expect.objectContaining({
					type: 'wouldDropToZero',
					response: 'floor',
					choice: 'automatic',
					woundInstead: '',
					chargePoolIdentifier: 'courage',
					...shape,
				}),
			),
		]);
	});

	it('floors the Oathsworn, spends the use, and a second drop goes to 0 HP', async () => {
		const oathsworn = creature('oathsworn');
		const { pools } = give(oathsworn, courage);

		expect(await resolveWouldDropToZero({ actor: oathsworn })).toMatchObject({
			response: 'floor',
			woundInstead: 0,
		});
		expect(pools.courage.current).toBe(0);
		expect((await resolveWouldDropToZero({ actor: oathsworn })).response).toBe('land');
	});

	it('floors an ally 4 spaces away and not an ally 5 spaces away', async () => {
		const oathsworn = creature('oathsworn');
		const near = creature('near');
		const far = creature('far');
		const { pools } = give(oathsworn, courage);
		place(near, oathsworn, 4);
		place(far, oathsworn, 5);

		expect((await resolveWouldDropToZero({ actor: far })).response).toBe('land');
		expect(pools.courage.current).toBe(1);
		expect((await resolveWouldDropToZero({ actor: near })).response).toBe('floor');
		expect(pools.courage.current).toBe(0);
		expect((await resolveWouldDropToZero({ actor: near })).response).toBe('land');
	});

	it('reaches 6 spaces with Improved Aura', async () => {
		const oathsworn = creature('oathsworn', ['feature:improved-aura']);
		const ally = creature('ally');
		give(oathsworn, courage);
		place(ally, oathsworn, 6);

		expect((await resolveWouldDropToZero({ actor: ally })).response).toBe('floor');
	});

	it('asks the GM to spend the use when the ally’s own player applies the damage', async () => {
		const oathsworn = creature('oathsworn');
		oathsworn.isOwner = false;
		const ally = creature('ally');
		const { pools, item } = give(oathsworn, courage);
		place(ally, oathsworn, 2);
		const query = vi.fn(async () => true);
		vi.stubGlobal('game', {
			...(globalThis as unknown as { game: object }).game,
			users: { activeGM: { query } },
		});

		expect((await resolveWouldDropToZero({ actor: ally })).response).toBe('floor');
		expect(query).toHaveBeenCalledWith(`${SYSTEM_ID}.spendRuleCharge`, {
			actorUuid: oathsworn.uuid,
			identifier: 'courage',
			amount: 1,
		});
		expect(item.update).not.toHaveBeenCalled();
		expect(pools.courage.current).toBe(1);
	});
});

describe('Glorious Reprieve', () => {
	const reprieve = readItem(GLORIOUS_REPRIEVE);

	it('floors you and allies in your aura and gives 1 Wound, with no pool', () => {
		expect(reprieve.system.rules).toEqual(
			[
				{ watch: 'self', reach: 0, predicate: {} },
				{ watch: 'allies', reach: 4, predicate: {} },
				{ watch: 'allies', reach: 6, predicate: { feature: 'improved-aura' } },
			].map((shape) =>
				expect.objectContaining({
					type: 'wouldDropToZero',
					response: 'floor',
					choice: 'automatic',
					woundInstead: '1',
					chargePoolIdentifier: '',
					...shape,
				}),
			),
		);
	});

	it('keeps the Oathsworn and an ally in reach at 1 HP with 1 Wound, every time', async () => {
		const oathsworn = creature('oathsworn');
		const ally = creature('ally');
		const far = creature('far');
		give(oathsworn, reprieve);
		place(ally, oathsworn, 3);
		place(far, oathsworn, 7);

		for (const actor of [oathsworn, ally, ally]) {
			expect(await resolveWouldDropToZero({ actor })).toMatchObject({
				response: 'floor',
				woundInstead: 1,
			});
		}
		expect((await resolveWouldDropToZero({ actor: far })).response).toBe('land');
	});

	it('still lets a hero die: the Wound it gives can be the last one', async () => {
		if (typeof Math.clamp !== 'function') {
			Math.clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
		}
		const hero = new NimbleBaseActor({
			_id: 'hero',
			name: 'Hero',
			type: 'character',
			system: { attributes: { hp: { value: 8, max: 10, temp: 0 }, wounds: { value: 5, max: 6 } } },
		} as never);
		const update = vi.fn(async () => undefined);
		Object.assign(hero, { update, rules: [], effects: [] });
		Object.defineProperty(hero, 'isOwner', { value: true, configurable: true });
		addDropRules(hero as unknown as { rules: unknown[] }, reprieve);

		await hero.applyDamage(12);

		expect(update).toHaveBeenCalledWith({
			'system.attributes.hp.value': 1,
			[`flags.${SYSTEM_ID}.damageTaken`]: 12,
		});
		expect(update).toHaveBeenCalledWith({ 'system.attributes.wounds.value': 6 });
	});
});
