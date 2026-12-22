/**
 * Live regression tests for the modifyIncomingAttack rule merged from dev:
 * target-side attack modifiers (disadvantage, autoMiss), automatic `reroll`
 * rules with outcome triggers, and the interactive reactions (a target-side
 * `reroll`, Interpose-style redirect) that the Defend window offers.
 *
 * Attacks are posted through the real activation flow against real tokens on
 * a viewed scene; the interactive reactions are exercised by clicking the
 * actual buttons on the card and in the Defend window. `primaryDieValue` seeds
 * only the primary d8 (1 = miss, 4 = hit, 8 = crit) — damage dice stay random,
 * so assertions target structure (flags, entries, formulas), never totals.
 *
 * Only the tests that react through the Defend window start a combat: the card
 * shows the hero buttons that open it only during a started combat.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
	attackFeatureData,
	clearTargets,
	createViewedTestScene,
	importPackItem,
	placeToken,
	purgeTestDocuments,
	reactInDefendWindow,
	ruleFeatureData,
	settle,
	targetToken,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Incoming Attack';

interface ReactionEntryLike {
	id: string;
	kind: 'reroll' | 'redirectToSelf' | 'spendPoolForDamage';
	source: 'baseline' | 'rule';
	label: string;
	tokenUuid: string | null;
	used: boolean;
}

interface AttackMessageLike {
	id: string;
	rolls: Array<{ options: Record<string, unknown>; formula: string }>;
	system: {
		isMiss: boolean;
		isCritical: boolean;
		targets: string[];
		incomingReactions: ReactionEntryLike[];
		rerolls: Array<{
			label: string;
			previous: { value: number; outcome: string | null } | null;
			next: { value: number; outcome: string | null } | null;
		}>;
		activation: { effects: Array<Record<string, unknown>> };
	};
}

interface CombatantActor {
	id: string;
	items: { find(predicate: (item: Item) => boolean): Item | undefined };
	createEmbeddedDocuments(type: 'Item', data: object[]): Promise<Array<{ id: string }>>;
	deleteEmbeddedDocuments(type: 'Item', ids: string[]): Promise<unknown>;
	update(changes: Record<string, unknown>): Promise<unknown>;
}

describe('incoming attack modifiers', () => {
	let attacker: CombatantActor;
	let defender: CombatantActor;
	let protector: CombatantActor;
	let scene: Scene;
	let attackerToken: TokenDocument;
	let defenderToken: TokenDocument;
	let protectorToken: TokenDocument;
	let combat: Combat | null = null;
	let originalSceneId: string | null = null;

	beforeAll(async () => {
		await purgeTestDocuments(TEST_PREFIX);
		originalSceneId = canvas.scene?.id ?? null;

		// The card shows its roll, and the reactions with it, on a hit only when
		// the damage node has a hit outcome, as pack attacks do.
		const claw = attackFeatureData(`${TEST_PREFIX} Claw`);
		Object.assign(claw.system.activation.effects[0]!, {
			on: {
				hit: [
					{
						id: 'atk-hit',
						type: 'damageOutcome',
						outcome: 'fullDamage',
						parentContext: 'hit',
						parentNode: 'atk',
					},
				],
			},
		});
		attacker = (await Actor.create({
			name: `${TEST_PREFIX} Attacker`,
			type: 'npc',
			items: [claw],
		} as Actor.CreateData)) as unknown as CombatantActor;
		defender = (await Actor.create({
			name: `${TEST_PREFIX} Defender`,
			type: 'character',
		})) as unknown as CombatantActor;
		protector = (await Actor.create({
			name: `${TEST_PREFIX} Protector`,
			type: 'character',
		})) as unknown as CombatantActor;
		for (const combatant of [defender, protector]) {
			await combatant.update({
				'system.attributes.hp.max': 12,
				'system.attributes.hp.value': 12,
			});
		}

		scene = await createViewedTestScene(`${TEST_PREFIX} Scene`);
		attackerToken = await placeToken(scene, {
			name: 'ia-attacker',
			actor: attacker as unknown as Actor,
			gx: 3,
			gy: 6,
			disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE,
		});
		defenderToken = await placeToken(scene, {
			name: 'ia-defender',
			actor: defender as unknown as Actor,
			gx: 7,
			gy: 6,
			disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		});
		// Far outside every redirect range until the redirect tests move it.
		protectorToken = await placeToken(scene, {
			name: 'ia-protector',
			actor: protector as unknown as Actor,
			gx: 20,
			gy: 20,
			disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		});
	}, 120_000);

	afterAll(async () => {
		await clearTargets();
		// Re-view the world's original scene before the test scene is deleted.
		if (originalSceneId) await game.scenes.get(originalSceneId)?.view();
		await purgeTestDocuments(TEST_PREFIX);
	});

	afterEach(async () => {
		await combat?.delete();
		combat = null;

		// A failed test can leave its Defend window open, which stops the next one.
		const leftOpen = document.querySelector('input[name="defend-option"]')?.closest('.roll-window');
		if (leftOpen) {
			leftOpen.querySelector<HTMLButtonElement>('.foot .btn:not(.primary)')?.click();
			await waitFor(() => !leftOpen.isConnected, 'the leftover Defend window to close');
		}
	});

	/** Post a real attack activation against the defender's token. */
	async function attack(primaryDieValue: number): Promise<AttackMessageLike> {
		await targetToken(defenderToken);
		const claw = attacker.items.find((item) => item.name === `${TEST_PREFIX} Claw`)!;
		const message = await (
			claw as unknown as {
				activate(options: Record<string, unknown>): Promise<{ id: string } | null>;
			}
		).activate({ fastForward: true, primaryDieValue });
		expect(message, 'the attack should post a chat card').toBeTruthy();
		await settle(400);
		return readMessage(message!.id);
	}

	/** Start a combat on the attacker's turn, and give the heroes an action to react with. */
	async function startCombat() {
		combat = (await Combat.create({ scene: scene.id, active: true } as Combat.CreateData))!;
		await combat.createEmbeddedDocuments(
			'Combatant',
			[attackerToken, defenderToken, protectorToken].map((token, index) => ({
				actorId: token.actorId,
				tokenId: token.id,
				sceneId: scene.id,
				type: token.actor!.type,
				system: { sort: index + 1 },
			})) as unknown as Combatant.CreateData[],
		);
		await combat.startCombat();
		expect(combat.combatant?.tokenId).toBe(attackerToken.id);
		for (const token of [defenderToken, protectorToken]) {
			const combatant = combat.combatants.find((each) => each.tokenId === token.id)!;
			await combatant.update({ 'system.actions.base.current': 1 } as Combatant.UpdateData);
		}
	}

	function readMessage(id: string): AttackMessageLike {
		return game.messages.get(id) as unknown as AttackMessageLike;
	}

	function damageNode(message: AttackMessageLike) {
		return message.system.activation.effects.find((node) => node.type === 'damage') as
			| { roll?: Record<string, unknown>; discardedRoll?: unknown }
			| undefined;
	}

	/** The reroll must not keep the set primary die value of the discarded roll. */
	function expectRerollDropsSetPrimaryDie(message: AttackMessageLike, seeded: number) {
		const discarded = damageNode(message)?.discardedRoll as
			| { options?: Record<string, unknown> }
			| undefined;
		expect(discarded?.options?.primaryDieValue).toBe(seeded);
		expect(message.rolls[0]!.options).not.toHaveProperty('primaryDieValue');
	}

	/**
	 * Reposition the protector by re-placing its token. On V14 an `update({x, y})`
	 * routes through the token movement system — the document coordinates trail
	 * the movement animation — so a fresh placement is the deterministic way to
	 * stage adjacency.
	 */
	async function moveProtectorTo(gx: number, gy: number) {
		await scene.deleteEmbeddedDocuments('Token', [protectorToken.id!]);
		protectorToken = await placeToken(scene, {
			name: 'ia-protector',
			actor: protector as unknown as Actor,
			gx,
			gy,
			disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		});
	}

	async function withDefenderRules(
		rules: Array<Record<string, unknown>>,
		body: () => Promise<void>,
	) {
		const [item] = await defender.createEmbeddedDocuments('Item', [
			ruleFeatureData(`${TEST_PREFIX} Defense`, rules),
		]);
		try {
			await body();
		} finally {
			await defender.deleteEmbeddedDocuments('Item', [item.id]);
		}
	}

	test('disadvantage applies to the attack roll with attribution', async () => {
		await withDefenderRules(
			[{ type: 'modifyIncomingAttack', modifier: 'disadvantage', label: 'Shroud of Gloom' }],
			async () => {
				const message = await attack(4);
				const roll = message.rolls[0]!;
				expect(roll.options.netRollMode).toBe(-1);
				const modifiers = roll.options.incomingAttackModifiers as Array<{ label: string }>;
				expect(modifiers?.some((entry) => entry.label === 'Shroud of Gloom')).toBe(true);
			},
		);
	}, 60_000);

	test('autoMiss forces a miss and suppresses all reaction offers', async () => {
		await withDefenderRules(
			[{ type: 'modifyIncomingAttack', modifier: 'autoMiss', label: 'Untouchable' }],
			async () => {
				// Would be a crit (primary die 8) without the forced miss.
				const message = await attack(8);
				expect(message.system.isMiss).toBe(true);
				expect(message.rolls[0]!.options.forceMiss).toBe(true);
				expect(message.system.incomingReactions).toHaveLength(0);
			},
		);
	}, 60_000);

	test('raiseMissThreshold forwards Parry to the attack roll', async () => {
		await withDefenderRules(
			[
				{
					type: 'modifyIncomingAttack',
					modifier: 'raiseMissThreshold',
					missThreshold: 2,
					label: 'Parry',
				},
			],
			async () => {
				const message = await attack(2);
				const roll = message.rolls[0]!;
				expect(message.system.isMiss).toBe(true);
				expect(roll.options.missThreshold).toBe(2);
				const modifiers = roll.options.incomingAttackModifiers as Array<{ label: string }>;
				expect(modifiers?.some((entry) => entry.label === 'Parry')).toBe(true);
			},
		);
	}, 60_000);

	test("an automatic reroll rule with the 'hit' outcome replaces a hit with a new roll", async () => {
		await withDefenderRules(
			[
				{
					type: 'reroll',
					usedBy: 'target',
					outcome: 'hit',
					automatic: true,
					label: 'Stubborn Defense',
				},
			],
			async () => {
				const message = await attack(4);
				const node = damageNode(message);
				expect(node?.discardedRoll).toBeTruthy();
				expect(node?.roll).not.toEqual(node?.discardedRoll);
				expectRerollDropsSetPrimaryDie(message, 4);

				expect(message.system.rerolls).toHaveLength(1);
				const [reroll] = message.system.rerolls;
				expect(reroll?.label).toBe('Stubborn Defense');
				expect(reroll?.previous?.value).toBe(4);
				expect(reroll?.next?.value).toBeGreaterThanOrEqual(1);
				expect(reroll?.next?.value).toBeLessThanOrEqual(8);

				const entry = message.system.incomingReactions.find(
					(candidate) => candidate.kind === 'reroll',
				);
				expect(entry?.used).toBe(true);
				expect(entry?.label).toBe('Stubborn Defense');
			},
		);
	}, 60_000);

	test('an automatic reroll rule respects its outcome trigger', async () => {
		await withDefenderRules(
			[
				{
					type: 'reroll',
					usedBy: 'target',
					outcome: 'hit',
					automatic: true,
					label: 'Stubborn Defense',
				},
			],
			async () => {
				const message = await attack(1);
				expect(message.system.isMiss).toBe(true);
				expect(damageNode(message)?.discardedRoll).toBeFalsy();
				expect(message.system.rerolls ?? []).toHaveLength(0);
			},
		);

		await withDefenderRules(
			[
				{
					type: 'reroll',
					usedBy: 'target',
					outcome: 'criticalHit',
					automatic: true,
					rollModeChange: -1,
					label: 'Crit Ward',
				},
			],
			async () => {
				// A plain hit must not trip the crit trigger.
				const plainHit = await attack(4);
				expect(damageNode(plainHit)?.discardedRoll).toBeFalsy();

				// A forced crit does, and the reroll is made at disadvantage.
				const crit = await attack(8);
				expect(damageNode(crit)?.discardedRoll).toBeTruthy();
				expectRerollDropsSetPrimaryDie(crit, 8);
				const sources = crit.rolls[0]!.options.rollModeSources as number[] | undefined;
				expect(sources).toContain(-1);
			},
		);
	}, 120_000);

	test('a target reroll (Pocket Sand) picked in the Defend window rerolls at disadvantage and spends a charge', async () => {
		const pocketSand = await importPackItem(
			defender as unknown as Actor,
			'nimble-class-features',
			(entry) => entry.name === 'Pocket Sand',
		);
		// The defender's token is unlinked, so the token's own actor holds the charges.
		const charges = () => {
			const pools = foundry.utils.getProperty(
				defenderToken.actor?.items.get(pocketSand.id!) ?? {},
				`flags.${game.system.id}.chargePools`,
			) as Record<string, { identifier: string; current: number }> | undefined;
			return Object.values(pools ?? {}).find((pool) => pool.identifier === 'pocket-sand')?.current;
		};
		try {
			await waitFor(() => (charges() ?? 0) > 0, 'Pocket Sand to fill its charge pool');
			await startCombat();
			const before = charges();

			const message = await attack(4);
			const pending = message.system.incomingReactions.find(
				(entry) => entry.kind === 'reroll' && !entry.used,
			);
			expect(pending?.label).toBe('Pocket Sand');
			expect(damageNode(message)?.discardedRoll).toBeFalsy();

			await reactInDefendWindow(message.id, defenderToken.actor!.name, 'defend', 'Pocket Sand');

			await waitFor(
				() =>
					readMessage(message.id).system.incomingReactions.some(
						(entry) => entry.id === pending!.id && entry.used,
					),
				'the reroll entry to be marked used',
			);
			const rerolled = readMessage(message.id);
			expect(damageNode(rerolled)?.discardedRoll).toBeTruthy();
			expectRerollDropsSetPrimaryDie(rerolled, 4);
			const sources = rerolled.rolls[0]!.options.rollModeSources as number[] | undefined;
			expect(sources).toContain(-1);
			expect(rerolled.system.rerolls.map((reroll) => reroll.label)).toEqual(['Pocket Sand']);

			// Once per attack: the feature gives no second reroll on this card.
			expect(
				rerolled.system.incomingReactions.some((entry) => entry.kind === 'reroll' && !entry.used),
			).toBe(false);
			await waitFor(() => charges() === before! - 1, 'Pocket Sand to spend one charge');
		} finally {
			await defender.deleteEmbeddedDocuments('Item', [pocketSand.id!]);
		}
	}, 120_000);

	test('rule-granted redirect (Aura of Refuge) swaps the target via the Defend window', async () => {
		const aura = await importPackItem(
			protector as unknown as Actor,
			'nimble-class-features',
			(entry) => entry.name === 'Aura of Refuge',
		);
		// 3 spaces from the defender: beyond the baseline Interpose range (2),
		// inside Aura of Refuge's rule range (4).
		await moveProtectorTo(10, 6);
		await settle(400);

		try {
			await startCombat();
			const message = await attack(4);
			const offer = message.system.incomingReactions.find(
				(entry) => entry.kind === 'redirectToSelf',
			);
			expect(offer?.source).toBe('rule');
			expect(offer?.label).toBe('Aura of Refuge');
			expect(offer?.tokenUuid).toBe(protectorToken.uuid);

			await reactInDefendWindow(message.id, protectorToken.actor!.name, 'interpose');

			await waitFor(() => {
				const targets = readMessage(message.id).system.targets;
				return targets.length === 1 && targets[0] === protectorToken.uuid;
			}, 'the attack target to swap to the protector');
			expect(
				readMessage(message.id).system.incomingReactions.find((entry) => entry.id === offer!.id)
					?.used,
			).toBe(true);

			await waitFor(() => {
				const events = foundry.utils.getProperty(
					readMessage(message.id),
					`flags.${game.system.id}.events`,
				) as Array<{ kind: string; about?: string[] }> | undefined;
				return !!events?.some(
					(event) => event.kind === 'interpose' && event.about?.includes(protectorToken.uuid!),
				);
			}, 'the Interpose line on the attack card');
		} finally {
			await protector.deleteEmbeddedDocuments('Item', [aura.id!]);
		}
	}, 120_000);

	test('baseline heroic Interpose is offered to an adjacent allied character', async () => {
		// 2 spaces from the defender, no redirect rule item any more.
		await moveProtectorTo(9, 6);
		await settle(400);

		const message = await attack(4);
		const offer = message.system.incomingReactions.find(
			(entry) => entry.kind === 'redirectToSelf' && entry.tokenUuid === protectorToken.uuid,
		);
		expect(offer?.source).toBe('baseline');
		expect(offer?.used).toBe(false);
	}, 60_000);
});
