import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	actorTransformFromItem,
	setEffects,
} from '../../../../tests/fixtures/actorTransformation.js';
import { unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.js';
import { Predicate } from '../../../etc/Predicate.js';
import type { UseItemFreeRule as UseItemFreeRuleClass } from '../useItemFree.js';

const useItemForFree = vi.fn(async (..._args: unknown[]) => true);
const isActiveGM = vi.fn(() => true);
const offerFreeUse = vi.fn(async (..._args: unknown[]) => true);
const hasRuleCharge = vi.fn((..._args: unknown[]) => true);
const findInitiativeCard = vi.fn(async (..._args: unknown[]): Promise<object | null> => null);

let UseItemFreeRule: typeof UseItemFreeRuleClass;

async function loadRule(): Promise<void> {
	vi.resetModules();
	vi.doMock('#utils/actor/useItemForFree.js', () => ({ useItemForFree }));
	vi.doMock('#utils/isActiveGM.js', () => ({ isActiveGM }));
	vi.doMock('#utils/useItemFree/offerFreeUse.js', () => ({ offerFreeUse }));
	vi.doMock('#utils/chargePool/ruleChargeGate.js', () => ({ hasRuleCharge }));
	vi.doMock('#utils/movement/findInitiativeCard.js', () => ({ findInitiativeCard }));
	({ UseItemFreeRule } = await import('../useItemFree.js'));
}

function makeActor(domain: string[] = [], type = 'character') {
	const actor = Object.create(Actor.prototype) as Record<string, unknown>;
	actor.type = type;
	actor.getDomain = () => new Set(domain);
	return actor;
}

const DAMAGE_STEP = { id: 'd', type: 'damage', parentContext: null, parentNode: null };

let ruleCount = 0;

function freeRule(
	actor: object | null,
	source: {
		triggers: string[];
		itemIdentifier?: string;
		freeOf?: string[];
		disabled?: boolean;
		predicate?: Record<string, unknown>;
		manaAtLeast?: number;
		upcast?: boolean;
		againstQuarry?: boolean;
	},
): UseItemFreeRuleClass {
	ruleCount += 1;
	const rule = new UseItemFreeRule({ type: 'useItemFree' } as never, { strict: false });
	const item = {
		actor,
		isEmbedded: !!actor,
		name: 'Furious Feature',
		uuid: `Actor.a.Item.feature-${ruleCount}`,
		getDomain: () => new Set(),
	};
	Object.defineProperty(rule, 'parent', { value: item, configurable: true });
	Object.assign(rule, {
		id: `rule-${ruleCount}`,
		label: '',
		itemIdentifier: source.itemIdentifier ?? 'rage',
		triggers: source.triggers,
		freeOf: source.freeOf ?? ['uses', 'mana'],
		manaAtLeast: source.manaAtLeast ?? 0,
		upcast: source.upcast ?? false,
		againstQuarry: source.againstQuarry ?? false,
		disabled: source.disabled ?? false,
		predicate: new Predicate((source.predicate ?? {}) as never),
	});
	return rule;
}

type TurnContext = Parameters<UseItemFreeRuleClass['onTurnEnd']>[0];
type UsedContext = Parameters<UseItemFreeRuleClass['onAttackReceived']>[0];
type ActivatedContext = Parameters<UseItemFreeRuleClass['onItemActivated']>[0];

function activated(
	sourceActor: object,
	system: Record<string, unknown>,
	cardId = 'card-1',
	sourceItem: object = { identifier: 'longsword' },
): ActivatedContext {
	return {
		sourceItem,
		sourceActor,
		card: { id: cardId, system: { activation: { effects: [DAMAGE_STEP] }, ...system } },
	} as unknown as ActivatedContext;
}

function turn(actor: object): TurnContext {
	return { combat: {}, combatant: {}, actor } as unknown as TurnContext;
}

function attack(
	sourceActor: object,
	targetActor: object,
	outcome: Partial<Pick<UsedContext, 'isCritical' | 'isMiss' | 'discardedCritTriggers'>>,
	cardId = 'card-1',
): UsedContext {
	return {
		sourceItem: {},
		sourceActor,
		targetActor,
		card: { id: cardId },
		isCritical: false,
		isMiss: false,
		...outcome,
	} as unknown as UsedContext;
}

describe('UseItemFreeRule', () => {
	beforeEach(async () => {
		useItemForFree.mockClear();
		isActiveGM.mockReturnValue(true);
		await loadRule();
	});

	it('is an item rule under triggers, free of uses by default, with no action choice', () => {
		const schema = UseItemFreeRule.defineSchema() as unknown as Record<
			string,
			{ initial?: unknown; element?: { choices?: Record<string, string> } }
		>;

		expect(UseItemFreeRule.worksOnEffects).toBe(false);
		expect(UseItemFreeRule.group).toBe('triggers');
		expect(UseItemFreeRule.description).toBe('NIMBLE.rules.useItemFree.description');
		expect(schema.freeOf.initial).toEqual(['uses', 'mana']);
		expect(schema.againstQuarry.initial).toBe(false);
		expect(Object.keys(schema.freeOf.element?.choices ?? {})).toEqual([
			'uses',
			'mana',
			'unlockedTier',
		]);
		expect(UseItemFreeRule.alwaysDispatchedEvents).toEqual([]);
	});

	it('uses the named item at the start of the actor turn, on the active GM', async () => {
		const actor = makeActor();

		await freeRule(actor, { triggers: ['onTurnStart'] }).onTurnStart(turn(actor));

		expect(useItemForFree).toHaveBeenCalledTimes(1);
		const [usedBy, identifier, free] = useItemForFree.mock.calls[0] as [
			unknown,
			string,
			{ of: string[]; reason: unknown },
		];
		expect(usedBy).toBe(actor);
		expect(identifier).toBe('rage');
		expect(free.of).toEqual(['uses', 'mana']);
		expect(free.reason).toEqual({
			key: 'NIMBLE.rules.useItemFree.cardLine',
			data: {
				trigger: { key: 'NIMBLE.rules.useItemFree.reasons.onTurnStart' },
				feature: 'Furious Feature',
			},
		});
	});

	it('passes its own free-of list; the activation adds actions', async () => {
		const actor = makeActor();

		await freeRule(actor, { triggers: ['onTurnEnd'], freeOf: ['mana'] }).onTurnEnd(turn(actor));

		expect((useItemForFree.mock.calls[0]?.[2] as { of: string[] }).of).toEqual(['mana']);
	});

	it('with Upcast on, asks for the window of the use, so a free spell can be upcast', async () => {
		const actor = makeActor();
		const firebrand = freeRule(actor, {
			triggers: ['onInitiative'],
			itemIdentifier: 'enchant-weapon',
			freeOf: ['mana'],
			upcast: true,
		});

		await firebrand.onInitiativeRolled({ actor } as never);

		expect(useItemForFree.mock.calls[0]?.[2]).toMatchObject({ of: ['mana'], upcast: true });
	});

	it('free of the unlocked tier, gives the use that, and only that use', async () => {
		const actor = makeActor();
		const rule = freeRule(actor, {
			triggers: ['onInitiative'],
			itemIdentifier: 'enchant-weapon',
			freeOf: ['mana', 'unlockedTier'],
			upcast: true,
		});

		await rule.onInitiativeRolled({ actor } as never);

		expect(useItemForFree.mock.calls[0]?.[2]).toMatchObject({ of: ['mana', 'unlockedTier'] });
	});

	it('with Upcast off, the use has no window', async () => {
		const actor = makeActor();

		await freeRule(actor, { triggers: ['onTurnEnd'] }).onTurnEnd(turn(actor));

		expect(useItemForFree.mock.calls[0]?.[2]).not.toHaveProperty('window');
	});

	it('does nothing for another creature, a trigger not in its list, or no item named', async () => {
		const actor = makeActor();

		await freeRule(actor, { triggers: ['onTurnStart'] }).onTurnStart(turn(makeActor()));
		await freeRule(actor, { triggers: ['onTurnEnd'] }).onTurnStart(turn(actor));
		await freeRule(actor, { triggers: ['onTurnStart'], itemIdentifier: ' ' }).onTurnStart(
			turn(actor),
		);

		expect(useItemForFree).not.toHaveBeenCalled();
	});

	it('does nothing when disabled or off an actor', async () => {
		const actor = makeActor();

		await freeRule(actor, { triggers: ['onTurnStart'], disabled: true }).onTurnStart(turn(actor));
		await freeRule(null, { triggers: ['onTurnStart'] }).onTurnStart(turn(actor));

		expect(useItemForFree).not.toHaveBeenCalled();
	});

	it('uses the item only while its predicate passes', async () => {
		const calm = makeActor();
		const dying = makeActor(['self:dying']);
		const predicate = { self: 'dying' };

		await freeRule(calm, { triggers: ['onTurnStart'], predicate }).onTurnStart(turn(calm));
		await freeRule(dying, { triggers: ['onTurnStart'], predicate }).onTurnStart(turn(dying));

		expect(useItemForFree).toHaveBeenCalledTimes(1);
		expect(useItemForFree.mock.calls[0]?.[0]).toBe(dying);
	});

	it('uses the item when an enemy crits the actor, once for each attack card', async () => {
		const actor = makeActor();
		const enemy = makeActor([], 'npc');
		const rule = freeRule(actor, { triggers: ['onCritReceived'] });

		await rule.onAttackReceived(attack(enemy, actor, {}));
		expect(useItemForFree).not.toHaveBeenCalled();

		await rule.onAttackReceived(attack(enemy, actor, { isCritical: true }));
		await rule.onAttackReceived(attack(enemy, actor, { isCritical: true }));
		expect(useItemForFree).toHaveBeenCalledTimes(1);

		await rule.onAttackReceived(attack(enemy, actor, { discardedCritTriggers: true }, 'card-2'));
		expect(useItemForFree).toHaveBeenCalledTimes(2);
	});

	it('does not use the item when an ally crits the actor', async () => {
		const actor = makeActor();
		const rule = freeRule(actor, { triggers: ['onCritReceived'] });

		await rule.onAttackReceived(attack(makeActor(), actor, { isCritical: true }));

		expect(useItemForFree).not.toHaveBeenCalled();
	});

	it('uses the item when the attack card of the actor misses, once for each card', async () => {
		const actor = makeActor();
		const rule = freeRule(actor, { triggers: ['onMiss'] });

		await rule.onItemActivated(activated(actor, { isMiss: true }));
		await rule.onItemActivated(activated(actor, { isMiss: true }));
		await rule.onItemActivated(activated(actor, {}, 'card-2'));
		await rule.onItemActivated(activated(makeActor(), { isMiss: true }, 'card-3'));

		expect(useItemForFree).toHaveBeenCalledTimes(1);
	});

	it('reads hit and crit from the card, and a discarded crit that keeps its triggers', async () => {
		const actor = makeActor();
		const onHit = freeRule(actor, { triggers: ['onHit'], itemIdentifier: 'hit' });
		const onCrit = freeRule(actor, { triggers: ['onCrit'], itemIdentifier: 'crit' });

		for (const rule of [onHit, onCrit]) {
			await rule.onItemActivated(activated(actor, {}, 'hit-card'));
			await rule.onItemActivated(activated(actor, { isCritical: true }, 'crit-card'));
			await rule.onItemActivated(
				activated(actor, { isMiss: true, discardedCritTriggers: true }, 'kept-card'),
			);
		}

		expect(useItemForFree.mock.calls.map((call) => call[1])).toEqual(['hit', 'crit', 'crit']);
	});

	it('does nothing for a card with no damage roll, a waiting Keep a Result, or a use of its own item', async () => {
		const actor = makeActor();
		const rule = freeRule(actor, { triggers: ['onHit'] });

		await rule.onItemActivated({
			sourceItem: {},
			sourceActor: actor,
			card: { id: 'plain', system: { activation: { effects: [] } } },
		} as unknown as ActivatedContext);
		await rule.onItemActivated(activated(actor, { pendingKeep: { id: 'k' } }, 'waiting'));
		await rule.onItemActivated(activated(actor, {}, 'own', { system: { identifier: 'rage' } }));

		expect(useItemForFree).not.toHaveBeenCalled();
	});

	it('forgets old cards, so the list of used cards does not grow', async () => {
		const actor = makeActor();
		const rule = freeRule(actor, { triggers: ['onMiss'] });

		for (let index = 0; index <= 200; index += 1) {
			await rule.onItemActivated(activated(actor, { isMiss: true }, `card-${index}`));
		}
		await rule.onItemActivated(activated(actor, { isMiss: true }, 'card-0'));

		expect(useItemForFree).toHaveBeenCalledTimes(202);
	});

	it('lets two cards make their uses at the same time', async () => {
		const actor = makeActor();
		const rule = freeRule(actor, { triggers: ['onMiss'] });

		await Promise.all([
			rule.onItemActivated(activated(actor, { isMiss: true }, 'card-a')),
			rule.onItemActivated(activated(actor, { isMiss: true }, 'card-b')),
		]);

		expect(useItemForFree).toHaveBeenCalledTimes(2);
	});

	it('passes an event that reaches one client on, so the active GM makes the use', async () => {
		const actor = makeActor();
		isActiveGM.mockReturnValue(false);

		await freeRule(actor, { triggers: ['onTurnEnd'] }).onTurnEnd(turn(actor));

		expect(useItemForFree).toHaveBeenCalledTimes(1);
	});

	it('stacks: each rule with the trigger makes its own use', async () => {
		const actor = makeActor();

		await freeRule(actor, { triggers: ['onRest'] }).onRest({ actor, restType: 'safe' } as never);
		await freeRule(actor, { triggers: ['onRest'], itemIdentifier: 'second-wind' }).onRest({
			actor,
			restType: 'safe',
		} as never);

		expect(useItemForFree.mock.calls.map((call) => call[1])).toEqual(['rage', 'second-wind']);
	});

	it('uses the item on a failed save only', async () => {
		const actor = makeActor();
		const rule = freeRule(actor, { triggers: ['onSaveFail'] });
		const save = (outcome: string) =>
			({ actor, saveType: 'strength', outcome, messageId: 'm' }) as never;

		await rule.onSaveResolved(save('pass'));
		await rule.onSaveResolved(save('fail'));

		expect(useItemForFree).toHaveBeenCalledTimes(1);
	});

	describe('the events of a Form', () => {
		const actorTransformEvent = (actor: object, events: string[]) =>
			({ actor, events, host: { cardId: 'form-card' } }) as never;

		it('uses the item on each event it has, on the card of that event', async () => {
			const actor = makeActor();
			const rule = freeRule(actor, { triggers: ['onReturnToNormal', 'onEndTransformation'] });

			await rule.onActorTransformEvent(actorTransformEvent(actor, ['onTransform']));
			await rule.onActorTransformEvent(actorTransformEvent(actor, ['onReturnToNormal']));

			expect(useItemForFree).toHaveBeenCalledTimes(1);
			expect(useItemForFree.mock.calls[0][2]).toMatchObject({
				host: { cardId: 'form-card' },
				reason: { data: { trigger: { key: 'NIMBLE.rules.useItemFree.reasons.onReturnToNormal' } } },
			});
		});

		it('acts after the Form is gone: its conditions passed when the event happened', async () => {
			const actor = makeActor([]);
			const rule = freeRule(actor, {
				triggers: ['onReturnToNormal'],
				predicate: { self: 'transformed' },
			});

			await rule.onActorTransformEvent(actorTransformEvent(actor, ['onReturnToNormal']));

			expect(useItemForFree).toHaveBeenCalledTimes(1);
		});

		it('links a use from a start or a change to the Form that it started, and one from an end to none', async () => {
			const actor = makeActor();
			const rule = freeRule(actor, {
				triggers: ['onTransform', 'onChangeForm', 'onReturnToNormal'],
			});
			const started = (events: string[], startedActorTransform?: string) =>
				({ actor, events, host: { cardId: 'form-card' }, startedActorTransform }) as never;

			await rule.onActorTransformEvent(started(['onTransform'], 'owl-form'));
			await rule.onActorTransformEvent(started(['onChangeForm'], 'rat-form'));
			await rule.onActorTransformEvent(started(['onReturnToNormal']));

			expect(
				useItemForFree.mock.calls.map((call) => (call[2] as { sparesForm?: string }).sparesForm),
			).toEqual(['owl-form', 'rat-form', undefined]);
		});

		it("does nothing for another creature's events", async () => {
			const rule = freeRule(makeActor(), { triggers: ['onTransform'] });

			await rule.onActorTransformEvent(actorTransformEvent(makeActor(), ['onTransform']));

			expect(useItemForFree).not.toHaveBeenCalled();
		});
	});

	describe('the host of the use', () => {
		const hostOf = (index = 0) =>
			(useItemForFree.mock.calls[index]?.[2] as { host?: unknown } | undefined)?.host;

		function turnIn(actor: object, place?: { round?: number; turn?: number | null }): TurnContext {
			const combat = { id: 'combat1', round: 3, turn: 1, turns: [] };
			const combatant = { id: 'cHero', name: 'Tessa', combat };
			return { combat, combatant, actor, ...(place ? { place } : {}) } as unknown as TurnContext;
		}

		it('a hit, a crit or a miss of the actor: the attack card', async () => {
			const actor = makeActor();

			await freeRule(actor, { triggers: ['onMiss'] }).onItemActivated(
				activated(actor, { isMiss: true }, 'attack-card'),
			);

			expect(hostOf()).toEqual({ cardId: 'attack-card' });
		});

		it('an enemy crit: the card of the attacker', async () => {
			const actor = makeActor();
			const enemy = makeActor([], 'npc');

			await freeRule(actor, { triggers: ['onCritReceived'] }).onAttackReceived(
				attack(enemy, actor, { isCritical: true }, 'enemy-card'),
			);

			expect(hostOf()).toEqual({ cardId: 'enemy-card' });
		});

		it('a turn start or end: the card of that turn moment, keyed as the Lasts Until ends', async () => {
			const actor = makeActor();

			await freeRule(actor, { triggers: ['onTurnStart'] }).onTurnStart(
				turnIn(actor, { round: 3, turn: 1 }),
			);
			await freeRule(actor, { triggers: ['onTurnEnd'] }).onTurnEnd(
				turnIn(actor, { round: 2, turn: 4 }),
			);

			expect(hostOf(0)).toEqual({
				moment: {
					key: 'combat1:3:cHero:turnStart',
					heading: { key: 'NIMBLE.lastsUntil.chat.heading.turnStart', data: { name: 'Tessa' } },
				},
			});
			expect(hostOf(1)).toEqual({
				moment: {
					key: 'combat1:2:cHero:turnEnd',
					heading: { key: 'NIMBLE.lastsUntil.chat.heading.turnEnd', data: { name: 'Tessa' } },
				},
			});
		});

		it('the host is plain data, so a GM query can carry it', async () => {
			const actor = makeActor();

			await freeRule(actor, { triggers: ['onTurnStart'] }).onTurnStart(
				turnIn(actor, { round: 3, turn: 1 }),
			);

			expect(JSON.parse(JSON.stringify(hostOf()))).toEqual(hostOf());
		});

		it('a turn outside a combat, or an event with no card: a card of that event', async () => {
			const actor = makeActor();

			await freeRule(actor, { triggers: ['onTurnStart'] }).onTurnStart(turn(actor));
			await freeRule(actor, { triggers: ['onRest'] }).onRest({ actor, restType: 'safe' } as never);

			const hosts = [hostOf(0), hostOf(1)] as Array<{ moment: { key: string } }>;
			expect(hosts.map((host) => host.moment.key)).toEqual([
				expect.stringMatching(/^once:/),
				expect.stringMatching(/^once:/),
			]);
			expect(hosts[1].moment.key).not.toBe(hosts[0].moment.key);
		});

		it('an Initiative roll: the Initiative card', async () => {
			const actor = makeActor();
			findInitiativeCard.mockResolvedValue({ id: 'init-card' });

			await freeRule(actor, { triggers: ['onInitiative'] }).onInitiativeRolled({
				actor,
				combatant: { id: 'c1' },
				rollId: 'r1',
			} as never);

			expect(hostOf()).toEqual({ cardId: 'init-card' });
		});
	});

	describe('when the actor casts a spell', () => {
		const spell = { type: 'spell', identifier: 'fireball', system: { identifier: 'fireball' } };
		function cast(actor: object, manaSpent: number, card: object | null = { id: 'spell-card' }) {
			return {
				sourceItem: spell,
				sourceActor: actor,
				card,
				manaSpent,
			} as unknown as ActivatedContext;
		}
		const primordial = (actor: object) =>
			freeRule(actor, {
				triggers: ['onSpellCast'],
				itemIdentifier: 'primordial-force',
				manaAtLeast: 2,
			});

		it('uses the item for a cast of the mana it asks or more, with the spell card as host', async () => {
			const actor = makeActor();

			await primordial(actor).onItemActivated(cast(actor, 2));
			await primordial(actor).onItemActivated(cast(actor, 3, { id: 'spell-card-2' }));

			expect(useItemForFree).toHaveBeenCalledTimes(2);
			const [, identifier, free] = useItemForFree.mock.calls[0] as [
				unknown,
				string,
				{ reason: unknown; host?: unknown },
			];
			expect(identifier).toBe('primordial-force');
			expect(free.host).toEqual({ cardId: 'spell-card' });
			expect(free.reason).toEqual({
				key: 'NIMBLE.rules.useItemFree.cardLine',
				data: {
					trigger: { key: 'NIMBLE.rules.useItemFree.reasons.onSpellCastMana', data: { mana: '2' } },
					feature: 'Furious Feature',
				},
			});
		});

		it('does not use it for less mana, a cast paid from a pool, or a use that is no spell', async () => {
			const actor = makeActor();
			const rule = primordial(actor);

			await rule.onItemActivated(cast(actor, 1));
			await rule.onItemActivated(cast(actor, 0, { id: 'pool-card' }));
			await rule.onItemActivated({
				...cast(actor, 2, { id: 'feature-card' }),
				sourceItem: { type: 'feature', identifier: 'rage' },
			} as unknown as ActivatedContext);
			await rule.onItemActivated(cast(makeActor(), 3, { id: 'other-card' }));

			expect(useItemForFree).not.toHaveBeenCalled();
		});

		it('uses it once for each card, for any cast with Mana at least 0, and with no card', async () => {
			const actor = makeActor();
			const any = freeRule(actor, { triggers: ['onSpellCast'], itemIdentifier: 'echo' });

			await any.onItemActivated(cast(actor, 0));
			await any.onItemActivated(cast(actor, 0));
			await any.onItemActivated(cast(actor, 0, null));

			expect(useItemForFree).toHaveBeenCalledTimes(2);
			expect((useItemForFree.mock.calls[1]?.[2] as { host?: unknown }).host).toEqual({
				moment: expect.objectContaining({ key: expect.stringMatching(/^once:/) }),
			});
		});
	});

	describe('a crit against your quarry', () => {
		function quarryActor(quarryUuid: string) {
			const actor = makeActor();
			(actor as { getFlag: (scope: string, key: string) => unknown }).getFlag = (_scope, key) =>
				key === 'toggledEffects'
					? { quarry: [{ actorUuid: quarryUuid, tokenUuid: null, name: 'Stag' }] }
					: undefined;
			return actor;
		}

		function crit(
			actor: object,
			targetUuid: string,
			cardId: string,
			sourceItem: object = { identifier: 'longsword' },
		): ActivatedContext {
			return {
				...activated(actor, { isCritical: true }, cardId, sourceItem),
				targetActors: [{ uuid: targetUuid }],
			} as ActivatedContext;
		}

		it('uses the item when the owner crits their quarry, from a weapon or a companion attack', async () => {
			const actor = quarryActor('Actor.quarry');
			const rule = freeRule(actor, {
				triggers: ['onCrit'],
				itemIdentifier: 'medium-ferocious',
				againstQuarry: true,
			});

			await rule.onItemActivated(crit(actor, 'Actor.quarry', 'weapon-card'));
			await rule.onItemActivated(
				crit(actor, 'Actor.quarry', 'companion-card', { identifier: 'small-go-for-the-throat' }),
			);

			expect(useItemForFree.mock.calls.map((call) => call[1])).toEqual([
				'medium-ferocious',
				'medium-ferocious',
			]);
		});

		it('does nothing for a crit against anyone else, or a crit with no struck creature', async () => {
			const actor = quarryActor('Actor.quarry');
			const rule = freeRule(actor, { triggers: ['onCrit'], againstQuarry: true });

			await rule.onItemActivated(crit(actor, 'Actor.other', 'other-card'));
			await rule.onItemActivated({
				...activated(actor, { isCritical: true }, 'empty-card'),
				targetActors: [],
			} as ActivatedContext);

			expect(useItemForFree).not.toHaveBeenCalled();
		});

		it('shows Against your quarry only when the triggers include You crit with an attack', () => {
			const schema = UseItemFreeRule.defineSchema() as unknown as Record<
				string,
				{ options?: { showWhen?: (data: object) => boolean } }
			>;
			const shows = (data: object) => schema.againstQuarry.options?.showWhen?.(data);

			expect(shows({ triggers: ['onHit', 'onCrit'] })).toBe(true);
			expect(shows({ triggers: ['onHit'] })).toBe(false);
			expect(shows({})).toBe(false);
		});

		it('still uses the item on a hit when Against your quarry is on', async () => {
			const actor = quarryActor('Actor.quarry');
			const rule = freeRule(actor, { triggers: ['onHit'], againstQuarry: true });

			await rule.onItemActivated({
				...activated(actor, {}, 'hit-card'),
				targetActors: [{ uuid: 'Actor.other' }],
			} as ActivatedContext);

			expect(useItemForFree).toHaveBeenCalledTimes(1);
		});
	});

	describe('a choice of items, a button, and a normal use', () => {
		const RAGE = {
			id: 'i-rage',
			uuid: 'Actor.a.Item.i-rage',
			name: 'Rage',
			img: 'rage.webp',
			type: 'feature',
			flags: {},
			system: { identifier: 'rage' },
		};
		const HOWL = {
			id: 'i-howl',
			uuid: 'Actor.a.Item.i-howl',
			name: 'Howl',
			img: 'howl.webp',
			type: 'feature',
			flags: {},
			system: { identifier: 'howl' },
		};
		const ref = (item: typeof RAGE) => ({
			identifier: item.system.identifier,
			name: item.name,
			img: item.img,
			uuid: item.uuid,
		});

		function holder(items: object[] = [RAGE, HOWL]) {
			return Object.assign(makeActor(), {
				uuid: 'Actor.a',
				name: 'Grom',
				items,
			});
		}

		function withFields(rule: UseItemFreeRuleClass, fields: Record<string, unknown>) {
			return Object.assign(rule, fields);
		}

		/** The actor is in a Form that the item with this identifier gave. */
		function inActorTransform<T extends object>(actor: T, identifier: string): T {
			setEffects(actor, actorTransformFromItem(identifier));
			return actor;
		}

		const offerOf = (index = 0) =>
			offerFreeUse.mock.calls[index] as [Record<string, unknown>, unknown] | undefined;

		beforeEach(() => {
			offerFreeUse.mockClear();
			hasRuleCharge.mockReset();
			hasRuleCharge.mockReturnValue(true);
			findInitiativeCard.mockReset();
			findInitiativeCard.mockResolvedValue(null);
		});

		it('reads a rule from before as one item, used at once, with no charge, choice or text', () => {
			const schema = UseItemFreeRule.defineSchema() as unknown as Record<
				string,
				{ initial?: unknown }
			>;

			expect(schema.uses.initial).toBe('item');
			expect(schema.how.initial).toBe('atOnce');
			expect(schema.items.initial).toEqual([]);
			expect(schema.chargePoolIdentifier.initial).toBe('');
			expect(schema.noTempHp.initial).toBe(false);
			expect(schema.chooseOne.initial).toBe('');
			expect(schema.cardText.initial).toBe('');
			expect(schema.notCurrentForm.initial).toBe(false);
		});

		it('shows each field only for the choices it is for', () => {
			const schema = UseItemFreeRule.defineSchema() as unknown as Record<
				string,
				{ options?: { showWhen?: (data: object) => boolean; choicesFor?: (d: object) => unknown } }
			>;
			const shows = (field: string, data: object) => schema[field].options?.showWhen?.(data);
			const button = { how: 'button', freeOf: ['mana'], triggers: [] };

			expect(shows('itemIdentifier', { uses: 'items' })).toBe(false);
			expect(shows('items', { uses: 'items' })).toBe(true);
			expect(shows('triggers', { how: 'asNormal' })).toBe(false);
			expect(shows('chooseOne', button)).toBe(true);
			expect(shows('cardText', { uses: 'items', how: 'atOnce' })).toBe(true);
			expect(shows('chooseOne', { how: 'asNormal' })).toBe(false);
			expect(shows('upcast', button)).toBe(false);
			expect(shows('upcast', { how: 'atOnce', freeOf: ['mana'] })).toBe(true);
			expect(schema.how.options?.choicesFor?.({ uses: 'items' })).toEqual(['button', 'asNormal']);
		});

		it('with a button, puts a line on the card of the event and uses nothing yet', async () => {
			const actor = holder();
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), {
				how: 'button',
				cardText: 'Rage now?',
			});

			await rule.onItemActivated(activated(actor, {}, 'hit-card'));

			expect(useItemForFree).not.toHaveBeenCalled();
			const [offer, host] = offerOf() ?? [];
			expect(host).toEqual({ cardId: 'hit-card' });
			expect(offer).toMatchObject({
				holder: { uuid: 'Actor.a', name: 'Grom' },
				items: [ref(RAGE)],
				free: {
					of: ['uses', 'mana'],
					reason: {
						key: 'NIMBLE.rules.useItemFree.cardLine',
						data: {
							trigger: { key: 'NIMBLE.rules.useItemFree.reasons.onHit' },
							feature: 'Furious Feature',
						},
					},
				},
				text: 'Rage now?',
			});
		});

		it('keeps the link to the Form that a start started on its button', async () => {
			const actor = holder();
			const rule = withFields(freeRule(actor, { triggers: ['onTransform'] }), {
				uses: 'spell',
				how: 'button',
				spellTiers: { lowest: 0, highest: 4 },
			});

			await rule.onActorTransformEvent({
				actor,
				events: ['onTransform'],
				host: { cardId: 'form-card' },
				startedActorTransform: 'owl-form',
			} as never);

			expect(offerOf()?.[0]).toMatchObject({
				spellTiers: { lowest: 0, highest: 4 },
				free: { sparesForm: 'owl-form', highestTier: 4, upcast: true },
			});
		});

		it('Cast a copy: a listed spell the actor does not have is on the line, and the line casts a copy', async () => {
			const mockery = {
				identifier: 'vicious-mockery',
				name: 'Vicious Mockery',
				img: 'mockery.webp',
				uuid: 'Compendium.nimble.spells.Item.mockery',
			};
			const lookup = (globalThis as Record<string, unknown>).fromUuidSync;
			(globalThis as Record<string, unknown>).fromUuidSync = (uuid: string) =>
				uuid === mockery.uuid ? { type: 'spell' } : null;
			const actor = holder([]);
			const rule = (copyIfNotOwned: boolean) =>
				withFields(freeRule(actor, { triggers: ['onHit'] }), {
					uses: 'items',
					how: 'button',
					items: [mockery],
					copyIfNotOwned,
				});
			const schema = UseItemFreeRule.defineSchema() as unknown as Record<
				string,
				{ initial?: unknown; options?: { showWhen?: (data: object) => boolean } }
			>;

			try {
				await rule(false).onItemActivated(activated(actor, {}, 'plain-card'));
				await rule(true).onItemActivated(activated(actor, {}, 'copy-card'));
			} finally {
				(globalThis as Record<string, unknown>).fromUuidSync = lookup;
			}

			expect(schema.copyIfNotOwned.initial).toBe(false);
			expect(schema.copyIfNotOwned.options?.showWhen?.({ uses: 'items' })).toBe(true);
			expect(schema.copyIfNotOwned.options?.showWhen?.({ uses: 'spell' })).toBe(false);
			expect(offerFreeUse).toHaveBeenCalledTimes(1);
			expect(offerOf()?.[0]).toMatchObject({ items: [mockery], copyIfNotOwned: true });
		});

		it('offers only the listed items that the actor has and can use, and no line for none', async () => {
			const actor = holder([HOWL]);
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), {
				uses: 'items',
				how: 'button',
				items: [ref(RAGE), ref(HOWL)],
			});

			await rule.onItemActivated(activated(actor, {}, 'card-a'));
			const none = withFields(freeRule(holder([]), { triggers: ['onHit'] }), {
				uses: 'items',
				how: 'button',
				items: [ref(RAGE)],
			});
			await none.onItemActivated(activated(none.actor as object, {}, 'card-b'));

			expect(offerFreeUse).toHaveBeenCalledTimes(1);
			expect(offerOf()?.[0].items).toEqual([ref(HOWL)]);
		});

		it('names an unidentified object by its unidentified name on the line', async () => {
			const { system, ...data } = unidentifiedRing();
			const ring = {
				...data,
				id: 'ring',
				uuid: 'Item.ring',
				img: 'ring.webp',
				system: { ...system, identifier: 'ring' },
			};
			const actor = holder([ring]);
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), {
				uses: 'items',
				how: 'button',
				items: [{ identifier: 'ring', name: 'Ring of Flight', img: null, uuid: null }],
			});

			await rule.onItemActivated(activated(actor, {}, 'hit-card'));

			expect(offerOf()?.[0].items).toEqual([
				{ identifier: 'ring', name: 'Plain Ring', img: 'ring.webp', uuid: 'Item.ring' },
			]);
		});

		it('with Not for the current form, offers the other items and keeps the setting for the click', async () => {
			const actor = inActorTransform(holder(), 'rage');
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), {
				uses: 'items',
				how: 'button',
				items: [ref(RAGE), ref(HOWL)],
				notCurrentForm: true,
			});

			await rule.onItemActivated(activated(actor, {}, 'card-form'));

			expect(offerOf()?.[0]).toMatchObject({ items: [ref(HOWL)], notCurrentForm: true });
		});

		it('a choice of items is never used at once: it gets a button', async () => {
			const actor = holder();
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), {
				uses: 'items',
				how: 'atOnce',
				items: [ref(RAGE), ref(HOWL)],
			});

			await rule.onItemActivated(activated(actor, {}, 'hit-card'));

			expect(useItemForFree).not.toHaveBeenCalled();
			expect(offerOf()?.[0].items).toEqual([ref(RAGE), ref(HOWL)]);
		});

		it('gives the line its Choose one name, pool and Gives no temp HP', async () => {
			const actor = holder();
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), {
				how: 'button',
				chooseOne: 'Savage Arsenal',
				chargePoolIdentifier: 'fury',
				noTempHp: true,
			});

			await rule.onItemActivated(activated(actor, {}, 'hit-card'));

			expect(offerOf()?.[0]).toMatchObject({
				choice: { name: 'Savage Arsenal', holderUuid: 'Actor.a' },
				free: { chargePool: 'fury', noTempHp: true },
			});
		});

		it('an event with no card: the rules of that event share one new card, a new event gets another', async () => {
			const actor = holder();
			const first = withFields(freeRule(actor, { triggers: ['onRest'] }), { how: 'button' });
			const second = withFields(freeRule(actor, { triggers: ['onRest'] }), { how: 'button' });
			const rest = { actor } as unknown as Parameters<UseItemFreeRuleClass['onRest']>[0];

			await first.onRest(rest);
			await second.onRest(rest);
			await first.onRest({ actor } as unknown as Parameters<UseItemFreeRuleClass['onRest']>[0]);

			const hosts = offerFreeUse.mock.calls.map((call) => call[1] as { moment: { key: string } });
			expect(hosts[0].moment.key).toMatch(/^once:/);
			expect(hosts[1]).toEqual(hosts[0]);
			expect(hosts[2].moment.key).not.toBe(hosts[0].moment.key);
		});

		it('a failed save: the line goes on the save card', async () => {
			const actor = holder();
			const rule = withFields(freeRule(actor, { triggers: ['onSaveFail'] }), { how: 'button' });

			await rule.onSaveResolved({
				actor,
				saveType: 'dexterity',
				outcome: 'fail',
				messageId: 'save-card',
			} as unknown as Parameters<UseItemFreeRuleClass['onSaveResolved']>[0]);

			expect(offerOf()?.[1]).toEqual({ cardId: 'save-card' });
		});

		it('an Initiative roll: the line goes on the Initiative card', async () => {
			const actor = holder();
			findInitiativeCard.mockResolvedValue({ id: 'init-card' });
			const rule = withFields(freeRule(actor, { triggers: ['onInitiative'] }), { how: 'button' });

			await rule.onInitiativeRolled({
				actor,
				combatant: { id: 'c1' },
				rollId: 'r1',
			} as unknown as Parameters<UseItemFreeRuleClass['onInitiativeRolled']>[0]);

			expect(findInitiativeCard).toHaveBeenCalledWith({ id: 'c1' }, 'r1');
			expect(offerOf()?.[1]).toEqual({ cardId: 'init-card' });
		});

		it('at once with a charge pool: uses the item only with a charge left, and the use pays it', async () => {
			const actor = holder();
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), {
				chargePoolIdentifier: 'fury',
				noTempHp: true,
			});

			hasRuleCharge.mockReturnValue(false);
			await rule.onItemActivated(activated(actor, {}, 'card-a'));
			hasRuleCharge.mockReturnValue(true);
			await rule.onItemActivated(activated(actor, {}, 'card-b'));

			expect(hasRuleCharge).toHaveBeenCalledWith(actor, 'fury');
			expect(useItemForFree).toHaveBeenCalledTimes(1);
			const [, , free] = useItemForFree.mock.calls[0] as [unknown, string, object];
			expect(free).toMatchObject({ chargePool: 'fury', noTempHp: true });
		});

		it('as normal: no line and no use when a trigger happens', async () => {
			const actor = holder();
			const rule = withFields(freeRule(actor, { triggers: ['onHit'] }), { how: 'asNormal' });

			await rule.onItemActivated(activated(actor, {}, 'hit-card'));

			expect(useItemForFree).not.toHaveBeenCalled();
			expect(offerFreeUse).not.toHaveBeenCalled();
		});

		describe('the normal use of the item', () => {
			it('is free, keeps the targets and names the rule, while the condition is true', () => {
				const actor = holder();
				const rule = withFields(freeRule(actor, { triggers: [], freeOf: ['mana'] }), {
					uses: 'items',
					how: 'asNormal',
					items: [ref(RAGE), ref(HOWL)],
					chargePoolIdentifier: 'fury',
					noTempHp: true,
				});

				expect(rule.freeNormalUse(HOWL)).toEqual({
					of: ['mana'],
					reason: {
						key: 'NIMBLE.rules.useItemFree.normalLine',
						data: { feature: 'Furious Feature' },
					},
					chargePool: 'fury',
					noTempHp: true,
					upcast: true,
					aimed: true,
				});
			});

			it('is not free for another item, a false condition, no charge, or another How', () => {
				const actor = holder();
				const make = (fields: Record<string, unknown> = {}, predicate?: Record<string, unknown>) =>
					withFields(freeRule(actor, { triggers: [], ...(predicate ? { predicate } : {}) }), {
						how: 'asNormal',
						...fields,
					});

				expect(make().freeNormalUse(HOWL)).toBeNull();
				expect(make({}, { self: 'dying' }).freeNormalUse(RAGE)).toBeNull();
				expect(make({ how: 'button' }).freeNormalUse(RAGE)).toBeNull();
				expect(make({ disabled: true }).freeNormalUse(RAGE)).toBeNull();
				hasRuleCharge.mockReturnValue(false);
				expect(make({ chargePoolIdentifier: 'fury' }).freeNormalUse(RAGE)).toBeNull();
				hasRuleCharge.mockReturnValue(true);
				expect(make().freeNormalUse(RAGE)).not.toBeNull();
			});

			it('with Not for the current form, is not free for the item that gave the current form', () => {
				const actor = inActorTransform(holder(), 'rage');
				const make = (notCurrentForm: boolean) =>
					withFields(freeRule(actor, { triggers: [] }), {
						uses: 'items',
						how: 'asNormal',
						items: [ref(RAGE), ref(HOWL)],
						notCurrentForm,
					});

				expect(make(true).freeNormalUse(RAGE)).toBeNull();
				expect(make(true).freeNormalUse(HOWL)).not.toBeNull();
				expect(make(false).freeNormalUse(RAGE)).not.toBeNull();
			});
		});
	});

	describe('a spell the player chooses', () => {
		const offerOf = (index = 0) =>
			offerFreeUse.mock.calls[index] as [Record<string, unknown>, unknown] | undefined;
		const spell = (tier: number, identifier = `spell-${tier}`) => ({
			type: 'spell',
			identifier,
			system: { identifier, tier },
		});
		const WEAPON = { type: 'weapon', identifier: 'longsword', system: { identifier: 'longsword' } };

		function caster() {
			return Object.assign(makeActor(), { uuid: 'Actor.a', name: 'Tessa', items: [] });
		}

		function spellRule(actor: object, fields: Record<string, unknown> = {}) {
			return Object.assign(freeRule(actor, { triggers: ['onCrit'], freeOf: ['uses', 'mana'] }), {
				uses: 'spell',
				how: 'button',
				spellTiers: { lowest: 0, highest: 0 },
				...fields,
			});
		}

		const crit = (actor: object, sourceItem: object, cardId = 'crit-card', extra = {}) =>
			({
				...activated(actor, { isCritical: true }, cardId, sourceItem),
				...extra,
			}) as ActivatedContext;

		beforeEach(() => {
			offerFreeUse.mockClear();
			useItemForFree.mockClear();
			hasRuleCharge.mockReturnValue(true);
		});

		it('reads a rule from before with a cantrip range, all attacks and its own roll mode', () => {
			const schema = UseItemFreeRule.defineSchema() as unknown as Record<
				string,
				{ initial?: unknown; fields?: Record<string, { initial?: unknown }> }
			>;
			const tiers = schema.spellTiers.fields ?? {};

			expect([tiers.lowest?.initial, tiers.highest?.initial]).toEqual([0, 0]);
			expect(schema.tieredSpellsOnly.initial).toBe(false);
			expect(schema.sameRollMode.initial).toBe(false);
		});

		it('shows the tiers for a spell, and the attack fields only for an attack trigger', () => {
			const schema = UseItemFreeRule.defineSchema() as unknown as Record<
				string,
				{ options?: { showWhen?: (data: object) => boolean; choicesFor?: (d: object) => unknown } }
			>;
			const shows = (field: string, data: object) => schema[field].options?.showWhen?.(data);

			expect(shows('spellTiers', { uses: 'spell' })).toBe(true);
			expect(shows('spellTiers', { uses: 'items' })).toBe(false);
			expect(shows('itemIdentifier', { uses: 'spell' })).toBe(false);
			expect(shows('items', { uses: 'spell' })).toBe(false);
			expect(shows('tieredSpellsOnly', { triggers: ['onCrit'] })).toBe(true);
			expect(shows('tieredSpellsOnly', { triggers: ['onTurnStart'] })).toBe(false);
			expect(shows('sameRollMode', { triggers: ['onHit'], how: 'button' })).toBe(true);
			expect(shows('sameRollMode', { triggers: ['onSpellCast'], how: 'button' })).toBe(false);
			expect(schema.how.options?.choicesFor?.({ uses: 'spell' })).toEqual(['button', 'asNormal']);
		});

		it('puts a line for a spell in the tier range, free of mana up to the highest tier', async () => {
			const actor = caster();
			const rule = spellRule(actor, { spellTiers: { lowest: 0, highest: 4 } });

			await rule.onItemActivated(crit(actor, spell(2)));

			const [offer, host] = offerOf() ?? [];
			expect(host).toEqual({ cardId: 'crit-card' });
			expect(offer).toMatchObject({
				items: [],
				spellTiers: { lowest: 0, highest: 4 },
				free: { of: ['uses', 'mana'], upcast: true, highestTier: 4 },
			});
		});

		it('a spell choice is never used at once: it gets a button', async () => {
			const actor = caster();
			const rule = spellRule(actor, { how: 'atOnce' });

			await rule.onItemActivated(crit(actor, spell(1)));

			expect(useItemForFree).not.toHaveBeenCalled();
			expect(offerFreeUse).toHaveBeenCalledTimes(1);
		});

		it('Tiered spells only: a crit with a tiered spell counts, a cantrip and a weapon do not', async () => {
			const actor = caster();
			const rule = spellRule(actor, { tieredSpellsOnly: true });

			await rule.onItemActivated(crit(actor, spell(0), 'cantrip-card'));
			await rule.onItemActivated(crit(actor, WEAPON, 'weapon-card'));
			await rule.onItemActivated(crit(actor, spell(1), 'spell-card'));

			expect(offerFreeUse).toHaveBeenCalledTimes(1);
			expect(offerOf()?.[1]).toEqual({ cardId: 'spell-card' });
		});

		it('several targets and several crits on one card give one line', async () => {
			const actor = caster();
			const rule = spellRule(actor);
			const targets = { targetActors: [makeActor(), makeActor()] };

			await rule.onItemActivated(crit(actor, spell(3), 'one-card', targets));
			await rule.onItemActivated(crit(actor, spell(3), 'one-card', targets));

			expect(offerFreeUse).toHaveBeenCalledTimes(1);
		});

		it('Same advantage or disadvantage: the line asks for the roll mode of its attack', async () => {
			const actor = caster();

			await spellRule(actor, { sameRollMode: true }).onItemActivated(crit(actor, spell(1), 'a'));
			await spellRule(actor).onItemActivated(crit(actor, spell(1), 'b'));

			expect(offerOf(0)?.[0]).toMatchObject({ sameRollMode: true });
			expect(offerOf(1)?.[0]).not.toHaveProperty('sameRollMode');
		});

		it('at once with Same advantage or disadvantage: the use starts with the roll mode of its card', async () => {
			const actor = caster();
			const rule = Object.assign(freeRule(actor, { triggers: ['onCrit'] }), { sameRollMode: true });
			const rolled = {
				...DAMAGE_STEP,
				roll: { class: 'DamageRoll', options: { rollMode: -1 } },
			};
			const context = crit(actor, WEAPON);
			(context.card as unknown as { system: { activation: object } }).system.activation = {
				effects: [rolled],
			};

			await rule.onItemActivated(context);

			const [, , free] = useItemForFree.mock.calls[0] as [unknown, string, object];
			expect(free).toMatchObject({ rollMode: -1 });
		});

		it('a use that this rule caused does not set it off again; one from another rule does', async () => {
			const actor = caster();
			const rule = spellRule(actor);
			const own = `${(rule.parent as unknown as { uuid: string }).uuid}:${rule.id}`;

			await rule.onItemActivated(crit(actor, spell(1), 'own', { free: { causedBy: [own] } }));
			await rule.onItemActivated(crit(actor, spell(1), 'other', { free: { causedBy: ['x:y'] } }));

			expect(offerFreeUse).toHaveBeenCalledTimes(1);
			expect(offerOf()?.[0]).toMatchObject({ free: { causedBy: ['x:y', own] } });
		});

		it('the school filters are off for a rule from before, and show only for a spell', () => {
			const field = (
				UseItemFreeRule.defineSchema() as unknown as Record<
					string,
					{
						fields: Record<string, { initial?: unknown }>;
						options?: { showWhen?: (data: object) => boolean };
					}
				>
			).spellSchools;

			expect(Object.keys(field.fields)).toEqual(['known', 'notCastThisTurn']);
			for (const school of Object.values(field.fields)) expect(school.initial).toBe(false);
			expect(field.options?.showWhen?.({ uses: 'spell' })).toBe(true);
			expect(field.options?.showWhen?.({ uses: 'items' })).toBe(false);
		});

		it('the line takes the school filters that are on, and none when both are off', async () => {
			const actor = caster();

			const schools = (known: boolean, notCastThisTurn: boolean) => ({
				spellSchools: { known, notCastThisTurn },
			});

			await spellRule(actor, schools(true, false)).onItemActivated(crit(actor, spell(1), 'a'));
			await spellRule(actor, schools(true, true)).onItemActivated(crit(actor, spell(1), 'b'));
			await spellRule(actor, schools(false, false)).onItemActivated(crit(actor, spell(1), 'c'));

			expect(offerOf(0)?.[0].spellSchools).toEqual({ known: true });
			expect(offerOf(1)?.[0].spellSchools).toEqual({ known: true, notCastThisTurn: true });
			expect(offerOf(2)?.[0]).not.toHaveProperty('spellSchools');
		});

		it('as normal: a spell of a school the filters leave out is not free', () => {
			const actor = Object.assign(caster(), {
				items: [
					{
						type: 'feature',
						system: { rules: [{ type: 'grantSpells', mode: 'auto', schools: ['wind'] }] },
					},
				],
			});
			const rule = spellRule(actor, {
				how: 'asNormal',
				spellSchools: { known: true, notCastThisTurn: false },
			});
			const ofSchool = (school: string) => ({
				...spell(0),
				system: { identifier: 'c', tier: 0, school },
			});

			expect(rule.freeNormalUse(ofSchool('wind'))).not.toBeNull();
			expect(rule.freeNormalUse(ofSchool('fire'))).toBeNull();
		});

		it('as normal: a spell in the tier range is free up to the highest tier, another is not', () => {
			const actor = caster();
			const rule = spellRule(actor, { how: 'asNormal', spellTiers: { lowest: 1, highest: 3 } });

			expect(rule.freeNormalUse(spell(2))).toMatchObject({ upcast: true, highestTier: 3 });
			expect(rule.freeNormalUse(spell(0))).toBeNull();
			expect(rule.freeNormalUse(spell(4))).toBeNull();
			expect(rule.freeNormalUse(WEAPON)).toBeNull();
		});
	});
});
