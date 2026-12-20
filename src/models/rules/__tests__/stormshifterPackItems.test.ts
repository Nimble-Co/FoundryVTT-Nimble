import { afterEach, describe, expect, it, vi } from 'vitest';
import { spendRuleCharge } from '#utils/chargePool/ruleChargeGate.js';
import type { RollToReroll } from '#utils/reroll/rollToReroll.js';
import { type Json, packRuleFailures, readItem } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import type { NimbleBaseRule } from '../base.js';
import { ChangeResultRule } from '../changeResult.js';

const ATTUNED_TO_NATURE =
	'packs/classFeatures/core/stormshifter/stormshifter-subclasses/circle-of-sky-and-storm/attuned-to-nature.json';

type RuleData = Json & { type: string; id: string };

/** A rule built from pack data, on an actor that holds its item. */
function liveRule<T extends NimbleBaseRule>(
	RuleClass: new (...args: never[]) => T,
	data: RuleData,
	parentName: string,
	actor: object,
): T {
	const parent = {
		isEmbedded: true,
		actor,
		parent: actor,
		name: parentName,
		uuid: `Actor.hero.Item.${parentName}`,
		getDomain: () => new Set<string>(),
	};
	const rule = new RuleClass({ type: data.type } as never, { parent, strict: false } as never);
	Object.assign(rule, {
		...data,
		predicate: new Predicate((data.predicate ?? {}) as never),
		...(data.otherCreature ? { otherCreature: new Predicate(data.otherCreature as never) } : {}),
	});
	Object.defineProperty(rule, 'parent', { get: () => parent, configurable: true });
	return rule;
}

describe('Attuned to Nature', () => {
	const item = readItem(ATTUNED_TO_NATURE);
	const rulesOf = (type: string) =>
		(item.system.rules as RuleData[]).filter((rule) => rule.type === type);

	/** A Stormshifter of level 7 who holds the item, with this many uses left. */
	function stormshifter(usesLeft: number) {
		const [pool] = rulesOf('chargePool');
		const owned = {
			id: 'attuned',
			name: item.name,
			flags: { nimble: { chargePools: { [pool.identifier]: { current: usesLeft, max: 1 } } } },
			rules: new Map([[pool.id, pool]]),
			update: vi.fn(async (_changes: Record<string, unknown>) => undefined),
		};
		const actor = {
			uuid: 'Actor.hero',
			type: 'character',
			flags: {},
			getDomain: () => new Set<string>(),
			getFlag: () => undefined,
			getRollData: () => ({ level: 7 }),
			items: { contents: [owned], get: (id: string) => (id === owned.id ? owned : undefined) },
			update: vi.fn(async () => undefined),
		};
		const [data] = rulesOf('changeResult');
		return { actor, owned, rule: liveRule(ChangeResultRule, data, item.name, actor) };
	}

	const SKILL = (key: string): RollToReroll => ({ kind: 'skillCheck', key });
	const SAVE = (key: string): RollToReroll => ({ kind: 'save', key });
	const offers = (rule: ChangeResultRule, roll: RollToReroll, result: 'failed' | 'succeeded') =>
		rule.offersUseOn({
			side: 'roller',
			roll,
			card: { total: 12, changes: [], roller: { getRollData: () => ({ level: 7 }) }, result },
		});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('adds LVL to the total of the skill check', () => {
		const { rule } = stormshifter(1);
		expect(rule.resultUseFor({ getRollData: () => ({ level: 7 }) } as never)).toEqual({
			change: 'add',
			value: 7,
			stat: '',
		});
	});

	it('is offered on any skill check, failed or not, and on no save; the GM says which checks count', () => {
		const { rule } = stormshifter(1);
		expect(offers(rule, SKILL('naturecraft'), 'failed')).toBe(true);
		expect(offers(rule, SKILL('stealth'), 'succeeded')).toBe(true);
		expect(offers(rule, SAVE('will'), 'failed')).toBe(false);
	});

	it('has 1 use, which comes back on a Safe Rest', () => {
		expect(rulesOf('chargePool')).toEqual([
			expect.objectContaining({
				scope: 'item',
				max: '1',
				recoveries: [{ trigger: 'safeRest', mode: 'refresh', value: '1' }],
			}),
		]);
	});

	it('a use spends the use, and with none left it is not offered', async () => {
		vi.stubGlobal('game', { ...game, settings: { get: () => true } });
		const { actor, owned, rule } = stormshifter(1);

		expect(await spendRuleCharge(actor as never, rule.rollUseCost.chargePoolIdentifier)).toBe(true);
		const [pool] = rulesOf('chargePool');
		expect(owned.update).toHaveBeenCalledWith(
			expect.objectContaining({
				'flags.nimble.chargePools': expect.objectContaining({
					[pool.identifier]: expect.objectContaining({ current: 0 }),
				}),
			}),
			expect.anything(),
		);
		expect(offers(stormshifter(0).rule, SKILL('naturecraft'), 'failed')).toBe(false);
	});

	it('every rule of the item passes its schema', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});
});

describe('Raging Tempest', () => {
	const RAGING_TEMPEST =
		'packs/classFeatures/core/stormshifter/stormshifter-subclasses/circle-of-sky-and-storm/raging-tempest.json';
	const item = readItem(RAGING_TEMPEST);
	const offerFreeUse = vi.fn(async (..._args: unknown[]) => true);

	async function ragingTempest() {
		vi.resetModules();
		vi.doMock('#utils/useItemFree/offerFreeUse.js', () => ({ offerFreeUse }));
		const { UseItemFreeRule } = await import('../useItemFree.js');
		const actor = Object.assign(Object.create(Actor.prototype), {
			uuid: 'Actor.hero',
			name: 'Tessa',
			type: 'character',
			items: [],
			getDomain: () => new Set<string>(),
		});
		const [data] = item.system.rules as RuleData[];
		return { actor, rule: liveRule(UseItemFreeRule, data, item.name as string, actor) };
	}

	const critWith = (actor: object, tier: number, cardId: string) =>
		({
			sourceActor: actor,
			sourceItem: {
				type: 'spell',
				identifier: `s${tier}`,
				system: { identifier: `s${tier}`, tier },
			},
			card: {
				id: cardId,
				system: { isCritical: true, activation: { effects: [{ id: 'd', type: 'damage' }] } },
			},
		}) as never;

	afterEach(() => {
		offerFreeUse.mockClear();
		vi.doUnmock('#utils/useItemFree/offerFreeUse.js');
	});

	it('a crit with a tiered spell gives one free cantrip of a known school not cast this turn, with the same advantage', async () => {
		const { actor, rule } = await ragingTempest();

		await rule.onItemActivated(critWith(actor, 0, 'cantrip-card'));
		await rule.onItemActivated(critWith(actor, 2, 'spell-card'));
		await rule.onItemActivated(critWith(actor, 2, 'spell-card'));

		expect(offerFreeUse).toHaveBeenCalledTimes(1);
		expect(offerFreeUse.mock.calls[0]).toEqual([
			expect.objectContaining({
				items: [],
				spellTiers: { lowest: 0, highest: 0 },
				spellSchools: { known: true, notCastThisTurn: true },
				sameRollMode: true,
				text: 'From a school you know and have not cast from this turn',
			}),
			{ cardId: 'spell-card' },
		]);
	});

	it('every rule of the item passes its schema', async () => {
		expect(await packRuleFailures(item)).toEqual([]);
	});
});
