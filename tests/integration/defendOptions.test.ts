/**
 * Live regression tests for Defend options (#1062): one that puts an effect on
 * the attacker until its next turn starts, and one on the Interpose row that
 * uses the Reroll rule of its item. The Defend window gets real clicks.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
	attackFeatureData,
	clearTargets,
	createViewedTestScene,
	getRuleAutomationEnabled,
	messageNode,
	placeToken,
	purgeTestDocuments,
	realClick,
	ruleFeatureData,
	setRuleAutomationEnabled,
	settle,
	targetToken,
	waitFor,
} from './liveHelpers.ts';

const TEST_PREFIX = 'V14 Defend Options';
const EFFECT_OPTION = `${TEST_PREFIX} Effect Option`;
const REROLL_OPTION = `${TEST_PREFIX} Reroll Option`;
const REROLL_RULE = `${TEST_PREFIX} Reroll Rule`;
const EFFECT_ID = 'defendOptBlinded';
const POOL = 'defend-options';
const ATTACK_DIE = 4;

interface CreatedItem {
	id: string;
	uuid: string;
}

interface AttackRoll {
	options: { primaryDieValue?: number };
}

interface TestActor {
	id: string;
	name: string;
	type: string;
	statuses: Set<string>;
	effects: { contents: Array<{ origin: string | null; statuses: Set<string> }> };
	items: { get(id: string): Item | undefined; getName(name: string): Item | undefined };
	createEmbeddedDocuments(type: 'Item', data: object[]): Promise<CreatedItem[]>;
	update(changes: Record<string, unknown>): Promise<unknown>;
}

interface AttackCard {
	id: string;
	system: {
		isMiss: boolean;
		activation: {
			effects: Array<{
				type: string;
				roll?: AttackRoll;
				discardedRoll?: AttackRoll | null;
			}>;
		};
		targets: string[];
		defends: unknown[];
		incomingReactions: Array<{
			kind: string;
			itemUuid?: string | null;
			targetTokenUuid?: string | null;
			used: boolean;
		}>;
		rerolls: Array<{ label: string }>;
	};
}

describe('Defend options', () => {
	let hero: TestActor;
	let ally: TestActor;
	let attacker: TestActor;
	let bystander: TestActor;
	const tokens = new Map<TestActor, TokenDocument>();
	let scene: Scene;
	let combat: Combat | null = null;
	let originalSceneId: string | null = null;
	let originalRuleAutomation: boolean;
	const panelStyle = document.createElement('style');

	beforeAll(async () => {
		originalSceneId = canvas.scene?.id ?? null;
		originalRuleAutomation = getRuleAutomationEnabled();
		await purgeTestDocuments(TEST_PREFIX);
		if (!originalRuleAutomation) await setRuleAutomationEnabled(true);
		// The GM's Combat System panel covers the Defend window and takes the clicks.
		panelStyle.textContent = '#nimble-minion-group-attack-panel { display: none !important; }';
		document.head.append(panelStyle);

		const create = async (name: string, type: 'character' | 'npc') => {
			const actor = (await Actor.create({
				name: `${TEST_PREFIX} ${name}`,
				type,
			} as Actor.CreateData)) as unknown as TestActor;
			await actor.update({
				'system.attributes.hp.max': 40,
				'system.attributes.hp.value': 40,
			});
			return actor;
		};
		hero = await create('Hero', 'character');
		ally = await create('Ally', 'character');
		attacker = await create('Attacker', 'npc');
		bystander = await create('Bystander', 'npc');

		// Without a hit outcome the card shows no damage, so there is nothing to Defend.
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
		await attacker.createEmbeddedDocuments('Item', [claw]);

		scene = await createViewedTestScene(`${TEST_PREFIX} Scene`);
		const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
		// The hero is next to the ally, in the range of an Interpose.
		for (const [actor, gx, disposition] of [
			[hero, 6, FRIENDLY],
			[ally, 7, FRIENDLY],
			[attacker, 8, HOSTILE],
			[bystander, 20, HOSTILE],
		] as const) {
			const token = await placeToken(scene, {
				name: actor.name,
				actor: actor as unknown as Actor,
				gx,
				gy: 6,
				disposition,
				actorLink: true,
			});
			tokens.set(actor, token);
		}
	}, 120_000);

	afterAll(async () => {
		panelStyle.remove();
		await clearTargets();
		if (originalSceneId) await game.scenes.get(originalSceneId)?.view();
		if (getRuleAutomationEnabled() !== originalRuleAutomation) {
			await setRuleAutomationEnabled(originalRuleAutomation);
		}
		await purgeTestDocuments(TEST_PREFIX);
	});

	afterEach(endCombat);

	/**
	 * Starts a combat with this turn order, goes to the turn of `current` in round 1, and gives the
	 * hero an action to react with.
	 */
	async function startCombat(order: TestActor[], current: TestActor) {
		combat = (await Combat.create({ scene: scene.id, active: true } as Combat.CreateData))!;
		await combat.createEmbeddedDocuments(
			'Combatant',
			order.map((actor, index) => ({
				actorId: actor.id,
				tokenId: tokens.get(actor)!.id,
				sceneId: scene.id,
				type: actor.type,
				system: { sort: index + 1 },
			})) as unknown as Combatant.CreateData[],
		);
		await combat.startCombat();
		expect(combat.turns.map((turn) => turn.actorId)).toEqual(order.map((actor) => actor.id));
		for (let turn = 0; turn < order.indexOf(current); turn += 1) await combat.nextTurn();
		expect(combat.combatant?.actorId).toBe(current.id);
		expect(combat.round).toBe(1);

		// The hero reacts on another creature's turn, and a reaction spends an action.
		const heroTurn = combat.combatants.find((each) => each.actorId === hero.id)!;
		await heroTurn.update({ 'system.actions.base.current': 1 } as Combatant.UpdateData);
	}

	/** Goes to the next turn, and gives the effects that end at its start the time to end. */
	async function nextTurn() {
		await combat!.nextTurn();
		await settle(1000);
	}

	async function endCombat() {
		await combat?.delete();
		combat = null;
	}

	const readCard = (id: string) => game.messages.get(id) as unknown as AttackCard;

	/** The attacker hits `target`. */
	async function attack(target: TestActor): Promise<AttackCard> {
		await targetToken(tokens.get(target)!);
		const claw = attacker.items.getName(`${TEST_PREFIX} Claw`) as unknown as {
			activate(options: Record<string, unknown>): Promise<{ id: string } | null>;
		};
		const message = await claw.activate({ fastForward: true, primaryDieValue: ATTACK_DIE });
		expect(message, 'the attack should post a chat card').toBeTruthy();
		const card = readCard(message!.id);
		expect(card.system.isMiss, 'the attack should hit').toBe(false);
		return card;
	}

	/**
	 * Opens the Defend window of the hero from the attack card, picks a row and the tick with
	 * the label `option`, and confirms, each with a real click. The value of the
	 * Defend row is `defend`, and of an Interpose row `interpose:<reaction id>`.
	 */
	async function reactWithOption(
		card: AttackCard,
		rowPrefix: 'defend' | 'interpose:',
		option: string,
	) {
		ui.sidebar?.expand();
		ui.sidebar?.changeTab('chat', 'primary');
		const heroButton = () =>
			[
				...(messageNode(card.id)?.querySelectorAll<HTMLButtonElement>('.nimble-defend__hero') ??
					[]),
			].find((button) => button.textContent?.includes(hero.name));
		await waitFor(() => !!heroButton(), "the hero's button on the attack card");
		// A real click goes to a place on the screen, so let the card, then the window, finish moving.
		await settle(500);
		const rowInput = () =>
			document.querySelector<HTMLInputElement>(
				`input[name="defend-option"][value^="${rowPrefix}"]`,
			);
		expect(
			document.querySelector('input[name="defend-option"]'),
			'no other Defend window should be open',
		).toBeNull();
		await realClick(heroButton()!);
		await waitFor(() => !!rowInput(), `the "${rowPrefix}" row of the Defend window`);
		await settle(500);
		const defendWindow = rowInput()!.closest('.roll-window')!;
		await realClick(rowInput()!);
		expect(rowInput()!.checked).toBe(true);

		const tick = [...defendWindow.querySelectorAll<HTMLElement>('.tick')]
			.find((label) => label.textContent?.includes(option))
			?.querySelector('input');
		expect(tick, 'the tick of the option').toBeTruthy();
		expect(tick!.disabled).toBe(false);
		await realClick(tick!);
		expect(tick!.checked).toBe(true);

		const confirm = defendWindow.querySelector('.foot .btn.primary');
		expect(confirm, 'the confirm button of the Defend window').toBeTruthy();
		await realClick(confirm!);
		await waitFor(() => !rowInput(), 'the Defend window to close');
	}

	describe('an effect on the attacker until its next turn starts', () => {
		let option: CreatedItem;

		beforeAll(async () => {
			[option] = (await hero.createEmbeddedDocuments('Item', [
				{
					...ruleFeatureData(EFFECT_OPTION, [
						{
							id: 'defendOptEffect1',
							type: 'defendOption',
							label: EFFECT_OPTION,
							way: 'withDefend',
							attackerEffectId: EFFECT_ID,
						},
					]),
					effects: [
						{
							_id: EFFECT_ID,
							name: 'Blinded by the Defend',
							type: 'nimble',
							transfer: false,
							statuses: ['blinded'],
							system: {
								lastsUntil: [
									{ kind: 'turn', boundary: 'start', clock: 'holder', span: 'nextTurn' },
								],
							},
						},
					],
				},
			])) as [CreatedItem];
		}, 60_000);

		const blindedByOption = () =>
			attacker.effects.contents.filter(
				(effect) => effect.origin === option.uuid && effect.statuses.has('blinded'),
			);

		/** The attacker hits the hero, who Defends with the option. */
		async function defendAgainstAttack() {
			const card = await attack(hero);
			await reactWithOption(card, 'defend', EFFECT_OPTION);
			await waitFor(() => blindedByOption().length === 1, 'the effect to go on the attacker');
			expect(readCard(card.id).system.defends).toHaveLength(1);
		}

		/** Goes through the turns of `others`: the attacker keeps the effect in each. */
		async function expectBlindedOnTurnsOf(others: TestActor[]) {
			for (const other of others) {
				await nextTurn();
				expect(combat!.combatant?.actorId).toBe(other.id);
				expect(blindedByOption(), `the effect on the turn of ${other.name}`).toHaveLength(1);
				expect(attacker.statuses.has('blinded')).toBe(true);
			}
		}

		async function expectEndsOnAttackerTurn(round: number) {
			await nextTurn();
			expect(combat!.combatant?.actorId).toBe(attacker.id);
			expect(combat!.round).toBe(round);
			await waitFor(() => blindedByOption().length === 0, 'the effect to end');
			expect(attacker.statuses.has('blinded')).toBe(false);
		}

		test('ends in the next round when the attacker already acted this round', async () => {
			await startCombat([hero, attacker, bystander, ally], bystander);
			await defendAgainstAttack();
			await expectBlindedOnTurnsOf([ally, hero]);
			await expectEndsOnAttackerTurn(2);
		}, 120_000);

		test("ends in this round when the attacker's turn is still to come", async () => {
			await startCombat([hero, bystander, ally, attacker], bystander);
			await defendAgainstAttack();
			await expectBlindedOnTurnsOf([ally]);
			await expectEndsOnAttackerTurn(1);
		}, 120_000);

		test('ends with the combat when the attacker is not in the turn order', async () => {
			await startCombat([hero, bystander, ally], bystander);
			await defendAgainstAttack();
			await expectBlindedOnTurnsOf([ally, hero, bystander]);
			expect(combat!.round).toBe(2);
			await endCombat();
			await waitFor(() => blindedByOption().length === 0, 'the effect to end with the combat');
			expect(attacker.statuses.has('blinded')).toBe(false);
		}, 120_000);
	});

	describe('a tick on the Interpose row that rerolls', () => {
		let option: CreatedItem;

		function charges(): number | undefined {
			const pools = foundry.utils.getProperty(
				hero.items.get(option.id) ?? {},
				`flags.${game.system.id}.chargePools`,
			) as Record<string, { identifier: string; current: number }> | undefined;
			return Object.values(pools ?? {}).find((pool) => pool.identifier === POOL)?.current;
		}

		beforeAll(async () => {
			// The rules have ids, as in the packs: without one, each data preparation gives a new id.
			[option] = (await hero.createEmbeddedDocuments('Item', [
				ruleFeatureData(REROLL_OPTION, [
					{
						id: 'defendOptPool001',
						type: 'chargePool',
						identifier: POOL,
						label: REROLL_OPTION,
						max: '2',
						initial: 'max',
					},
					{
						id: 'defendOptReroll1',
						type: 'reroll',
						label: REROLL_RULE,
						rolls: ['attack'],
						usedBy: 'target',
						oncePerRoll: true,
						chargePoolIdentifier: POOL,
						chargeCost: 1,
					},
					{
						id: 'defendOptTick001',
						type: 'defendOption',
						label: REROLL_OPTION,
						way: 'withDefend',
						useReroll: true,
						alsoInterpose: true,
					},
				]),
			])) as [CreatedItem];
			await waitFor(() => charges() === 2, 'the charge pool to fill');
		}, 60_000);

		test('makes the hero the target, rerolls for the hero, and spends the cost of the Reroll rule', async () => {
			await startCombat([hero, attacker, ally], attacker);
			const heroToken = tokens.get(hero)!.uuid;
			const card = await attack(ally);
			const heroRerolls = () =>
				readCard(card.id).system.incomingReactions.filter(
					(entry) => entry.kind === 'reroll' && entry.itemUuid === option.uuid,
				);
			expect(card.system.targets).toEqual([tokens.get(ally)!.uuid]);
			expect(heroRerolls()).toHaveLength(0);
			expect(charges()).toBe(2);

			await reactWithOption(card, 'interpose:', REROLL_OPTION);

			await waitFor(() => heroRerolls().some((entry) => entry.used), 'the reroll to be used');
			expect(heroRerolls()).toHaveLength(1);
			expect(heroRerolls()[0]!.targetTokenUuid).toBe(heroToken);
			const { activation, targets, rerolls, defends } = readCard(card.id).system;
			expect(targets).toEqual([heroToken]);
			expect(rerolls.map((reroll) => reroll.label)).toEqual([REROLL_RULE]);
			const damage = activation.effects.find((node) => node.type === 'damage');
			expect(damage?.discardedRoll?.options.primaryDieValue).toBe(ATTACK_DIE);
			expect(damage?.roll?.options).toBeTruthy();
			expect(damage?.roll?.options).not.toHaveProperty('primaryDieValue');
			expect(defends).toHaveLength(0);
			await waitFor(() => charges() === 1, 'the reroll to spend one charge');
			await settle(1000);
			expect(charges(), 'the reroll should spend only one charge').toBe(1);
		}, 120_000);
	});
});
