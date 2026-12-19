import type { EffectNode } from '#types/effectTree.js';
import type { RollStat, StatChoice } from '#types/rollStat.d.ts';
import { DamageRoll } from '../../dice/DamageRoll.js';
import {
	type RecoveryTriggerChange,
	rerollRecoveryChange,
} from '../chargePool/chargePoolReroll.js';
import { clearTurnUse, usedThisTurn } from '../combat/perTurnUse.js';
import type { AttackDelivery } from '../damage/attackDelivery.js';
import { originIdentifierOfRoll } from '../damage/attackOrigin.js';
import { spendCritDiceUses } from '../damage/collectCritDice.js';
import {
	appendExtraDamageToRoll,
	appendFlavoredBonusToRoll,
	findPrimaryDamageNode,
	removeFlavoredBonusesFromRoll,
	replaceDamageRollInRollsSource,
} from '../damage/foldBonusIntoPrimaryDamage.js';
import { type DicePoolConsumer, getDicePoolConsumers } from '../dicePool/dicePoolConsumers.js';
import { setPoolFaces } from '../dicePool/dicePoolRefill.js';
import { getPools as getDicePools } from '../dicePool/dicePoolSync.js';
import type { DicePoolState } from '../dicePool/types.js';
import { shownItemName } from '../documents/shownItemName.js';
import {
	type AttackOutcomeView,
	CRIT_BONUS_ROLE,
	type IncomingReactionEntry,
	type RollChange,
	termsHaveCritD20,
	termsHaveDieAtMax,
	termsHaveRole,
} from '../incomingReactions/incomingReactionEntry.js';
import { resultChangesOf } from '../rolls/resultChanges.js';
import { flattenEffectsTree } from '../treeManipulation/flattenEffectsTree.js';
import { reconstructEffectsTree } from '../treeManipulation/reconstructEffectsTree.js';
import { alliesOnCard } from './rerollAllies.js';
import {
	collectRerollEntries,
	offerStands,
	type RerollAlly,
	type RerollingActor,
	type RerollRollContext,
	type RerollRollOutcome,
} from './rerollEntries.js';
import { withoutCannotMiss } from './rerollOptions.js';
import type { PreparedReroll, RerollableRoll, RerollRollTarget } from './rerollRollTarget.js';
import { ROLL_STATS, statsInFormula, swapStatInFormula } from './rollStat.js';

function critDiceKeysOf(serialized: DamageRoll.SerializedData): string[] {
	const keys = critDiceLinesKeys(serialized.terms);
	return [...new Set(keys)];
}

function critDiceLinesKeys(terms: unknown): string[] {
	return ((terms ?? []) as Array<{ options?: { critDiceKey?: string } }>).flatMap((term) =>
		term?.options?.critDiceKey ? [term.options.critDiceKey] : [],
	);
}

/** The fields of an activation card's system data that a reroll reads. */
interface DamageCardSystem {
	targets?: string[];
	isCritical?: boolean;
	isMiss?: boolean;
	activation?: {
		effects: unknown[];
		targets?: { singleTargetAttack?: boolean };
		[key: string]: unknown;
	};
	incomingReactions?: IncomingReactionEntry[];
	rollChanges?: RollChange[];
	damageApplied?: boolean;
}

/** The activation card the damage-card roll target reads and writes. */
interface DamageCard {
	system(): DamageCardSystem;
	/** The card's `rolls` source. */
	rollsSource(): string[];
	/** The actor that made the attack. */
	attacker(): RerollingActor | null;
	delivery(): AttackDelivery;
	/** The item the attack was made with, when the card has one. */
	itemUuid?(): string | null;
	/** The weapon an ability attacked with, when the card records one. */
	weaponUuid?(): string | null;
	/** The card's Movement Offers once its outcome changes. */
	movementOfferChanges(changes: Record<string, unknown>): Record<string, unknown>;
	update(changes: Record<string, unknown>): Promise<unknown>;
	/** Make the attacker's charge recoveries follow the roll that now stands. */
	followChargeRecovery(change: RecoveryTriggerChange): Promise<void>;
}

/** A card's primary DamageRoll node, inside a working copy of its activation. */
interface PrimaryDamageRoll {
	activation: { effects: unknown[]; [key: string]: unknown };
	nodes: EffectNode[];
	damageNode: EffectNode & { roll?: Record<string, unknown>; discardedRoll?: unknown };
}

/**
 * The kept primary die result of a serialized DamageRoll, or null. Reads a
 * copy, because `fromData` writes option defaults into the data it is given.
 */
function primaryDieResult(serialized: DamageRoll.SerializedData): number | null {
	try {
		return DamageRoll.fromData(foundry.utils.deepClone(serialized)).primaryDieValue ?? null;
	} catch {
		return null;
	}
}

/** The card's primary DamageRoll node, with a working copy of the activation. */
function findPrimaryDamageRoll(system: DamageCardSystem): PrimaryDamageRoll | null {
	const activation = foundry.utils.deepClone(system.activation ?? { effects: [] });
	const nodes = flattenEffectsTree((activation.effects ?? []) as EffectNode[]);
	const damageNode = findPrimaryDamageNode(nodes) as PrimaryDamageRoll['damageNode'] | undefined;
	if (!damageNode?.roll) return null;
	return { activation, nodes, damageNode };
}

/** Whether the card's primary damage roll was made to miss by force. */
function isForcedMiss(found: PrimaryDamageRoll | null): boolean {
	return (
		(found?.damageNode.roll as { options?: { forceMiss?: boolean } } | undefined)?.options
			?.forceMiss === true
	);
}

type RollOptionsView = {
	options?: {
		canCrit?: unknown;
		forcedCrit?: unknown;
		maxDamage?: unknown;
		explosionStyle?: unknown;
		isVicious?: unknown;
		origin?: { identifier?: string; uuid?: string } | null;
		offerSource?: string;
		fixedAmount?: unknown;
	} | null;
	terms?: readonly unknown[];
	originalFormula?: string;
	formula?: string;
} | null;

/** The formula of the card's primary attack, with its stat parts unresolved. */
function attackFormula(rolled: RollOptionsView | undefined, node?: EffectNode | null): string {
	return (
		rolled?.originalFormula ??
		(node as { formula?: string } | null)?.formula ??
		rolled?.formula ??
		''
	);
}

/**
 * A damage card's roll with this outcome, as the reroll gate sees it. The
 * allies are those the card was posted with, unless the caller scanned anew.
 */
function damageRollContext(
	card: DamageCard,
	outcome: AttackOutcomeView,
	forcedMiss: boolean,
	allies: RerollAlly[] = alliesOnCard(card.system().incomingReactions ?? []),
): RerollRollContext {
	// A rolled attack has its options; a card's system data reads them from its primary roll.
	const rolled = (
		(outcome as RollOptionsView)?.options
			? outcome
			: findPrimaryDamageRoll(card.system())?.damageNode.roll
	) as RollOptionsView | undefined;
	const itemUuid = card.itemUuid?.() ?? null;
	const weaponUuid = card.weaponUuid?.() ?? null;
	const primaryNode = findPrimaryDamageRoll(card.system())?.damageNode;
	const damageType = (primaryNode as { damageType?: string } | undefined)?.damageType;
	const stats = statsInFormula(attackFormula(rolled, primaryNode));
	const originIdentifier = originIdentifierOfRoll(rolled?.options);
	const originUuid = rolled?.options?.origin?.uuid;
	const upcastSteps =
		(card.system() as { upcast?: { upcastSteps?: number } | null }).upcast?.upcastSteps ?? 0;
	return {
		attacker: card.attacker(),
		allies,
		targets: (card.system().targets ?? []).map((tokenUuid) => ({
			tokenUuid,
			actor: (fromUuidSync(tokenUuid) as { actor?: RerollingActor | null } | null)?.actor,
		})),
		...(card.system().activation?.targets?.singleTargetAttack === true
			? { firstTargetDecides: true }
			: {}),
		roll: {
			kind: 'attack',
			delivery: card.delivery(),
			...(itemUuid ? { itemUuid } : {}),
			...(weaponUuid ? { weaponUuid } : {}),
			...(damageType ? { damageTypes: [damageType] } : {}),
			...(stats.length > 0 ? { stats } : {}),
			...(upcastSteps > 0 ? { upcastSteps } : {}),
			...(originIdentifier || originUuid
				? {
						origin: {
							...(originIdentifier ? { identifier: originIdentifier } : {}),
							...(originUuid ? { uuid: originUuid } : {}),
						},
					}
				: {}),
		},
		outcome: {
			isCritical: outcome.isCritical,
			isMiss: outcome.isMiss,
			critStays: outcome.isCritical === true && rolled?.options?.forcedCrit === 'always',
			canCrit: rolled?.options?.canCrit === true,
			noDice: rolled?.options?.maxDamage !== undefined || rolled?.options?.fixedAmount === true,
			vicious: rolled?.options?.explosionStyle === 'vicious' || rolled?.options?.isVicious === true,
			hasCritD20: termsHaveCritD20(rolled?.terms),
			hasCritBonusDice: termsHaveRole(rolled?.terms, CRIT_BONUS_ROLE),
			anyDieAtMax: termsHaveDieAtMax(rolled?.terms),
		},
		forcedMiss,
	};
}

/** The stat a new attack swaps out: the rule's stat when the formula has it, else its first. */
function statToSwap(formula: string, limit: string | undefined): RollStat | null {
	const stats = statsInFormula(formula);
	return stats.find((stat) => stat === limit) ?? stats[0] ?? null;
}

function attackStatChoices(
	previous: DamageRoll.SerializedData,
	limit: string | undefined,
): StatChoice[] {
	const formula = previous.originalFormula ?? previous.formula ?? '';
	const from = statToSwap(formula, limit);
	if (!from) return [];
	const data = (previous.data ?? {}) as Record<string, unknown>;
	return ROLL_STATS.flatMap((stat) => {
		const mod = data[stat];
		return stat !== from && typeof mod === 'number' ? [{ stat, mod }] : [];
	});
}

/**
 * The live pool and consumer an offer's dice come from, re-resolved from the
 * rules rather than stored on the entry (the same lookup the offer's picker
 * makes), so a retargeted consumer does not strand the offer.
 */
function findOfferSource(
	entry: IncomingReactionEntry,
): { actor: Actor.Implementation; pool: DicePoolState; consumer: DicePoolConsumer } | null {
	const actor = fromUuidSync(entry.actorUuid as `Actor.${string}`) as Actor.Implementation | null;
	if (!actor) return null;

	const itemId = entry.itemUuid
		? ((fromUuidSync(entry.itemUuid as `Item.${string}`) as { id?: string } | null)?.id ?? null)
		: null;

	for (const pool of getDicePools(actor)) {
		const consumer = getDicePoolConsumers(actor, pool, {
			includeCardOffers: true,
			includeUnusable: true,
		}).find(
			(candidate) => candidate.ruleId === entry.ruleId && (!itemId || candidate.itemId === itemId),
		);
		if (consumer) return { actor, pool, consumer };
	}

	return null;
}

/**
 * Put a card-side spend's dice back in the pool they came from. The pool is
 * re-resolved from the live rules rather than stored on the entry, the same
 * way the offer's picker finds it, so a retargeted consumer does not strand
 * the refund. `setPoolFaces` clamps to the pool's maximum, so a pool refilled
 * since the spend never overflows.
 */
async function refundSpentPoolFaces(entry: IncomingReactionEntry): Promise<boolean> {
	const faces = entry.usedFaces ?? [];
	if (faces.length === 0) return false;

	const source = findOfferSource(entry);
	if (!source) return false;

	return setPoolFaces(source.actor, source.pool.id, [...source.pool.faces, ...faces], 'refund');
}

/**
 * A used spend whose bonus was folded into the primary damage roll. A typed
 * spend was posted as its own damage packet, on a node a reroll never
 * touches, so carrying it would pay the bonus twice. A consumer that has
 * since vanished counts as folded, which risks an unearned bonus rather than
 * silently eating a paid-for one.
 */
function isFoldedSpend(entry: IncomingReactionEntry): boolean {
	if (entry.kind !== 'spendPoolForDamage' || !entry.used || typeof entry.usedAmount !== 'number') {
		return false;
	}
	return !findOfferSource(entry)?.consumer.damageType;
}

/**
 * Carry already-folded card-side spends onto the roll a reroll produced.
 *
 * The rebuild starts from the discarded roll's `originalFormula`, so a bonus
 * folded into the old roll's terms is simply not in the new one. Left alone
 * the damage silently disappears while the dice stay spent and the card's
 * attribution line keeps claiming it. The bonus is re-appended to the fresh
 * roll before it reaches the damage node, so the node and the message's
 * `rolls` source pick it up together.
 *
 * A spend the new outcome still satisfies is folded in again. One it does
 * not (a crit-only spend on an attack that is no longer a crit) was never
 * owed, so the dice go back and the offer reverts to unused, which leaves it
 * for the reroll flow to drop as stale. If the dice cannot be returned
 * (the pool or its item is gone), the bonus is re-folded instead: an
 * unearned bonus beats charging the player for damage the card never shows.
 */
async function carryFoldedSpendsAcrossReroll(
	rollJson: Record<string, unknown>,
	entries: IncomingReactionEntry[],
	outcome: RerollRollOutcome,
): Promise<{ roll: Record<string, unknown>; entries: IncomingReactionEntry[] }> {
	let roll = rollJson;

	const refold = (entry: IncomingReactionEntry, amount: number) => {
		const itemName = entry.itemUuid
			? shownItemName(fromUuidSync(entry.itemUuid as `Item.${string}`)) || entry.label
			: entry.label;
		roll = appendFlavoredBonusToRoll(roll, amount, itemName);
	};

	const carriedEntries: IncomingReactionEntry[] = [];
	for (const entry of entries) {
		const amount = entry.usedAmount;
		if (!isFoldedSpend(entry) || typeof amount !== 'number') {
			carriedEntries.push(entry);
			continue;
		}

		if (offerStands(entry, outcome)) {
			refold(entry, amount);
			carriedEntries.push(entry);
			continue;
		}

		if (await refundSpentPoolFaces(entry)) {
			carriedEntries.push({
				...entry,
				used: false,
				usedAmount: null,
				usedPoolLabel: '',
				usedFaces: [],
			});
			continue;
		}

		refold(entry, amount);
		carriedEntries.push(entry);
	}

	return { roll, entries: carriedEntries };
}

/** The extra damage roll changes of the card, then the `added` ones it does not have yet. */
function extraDamageChanges(card: DamageCard, added: readonly RollChange[] = []): RollChange[] {
	const applied = card.system().rollChanges ?? [];
	const keys = new Set(applied.map((change) => change.key));
	return [...applied, ...added.filter((change) => !keys.has(change.key))].filter(
		(change) => change.kind === 'extraDamage',
	);
}

/**
 * Get `newRoll` ready to go on the card in place of its primary damage roll;
 * the second result stands. Crit, miss, folded spends, the charge recovery and
 * Movement Offers follow the new roll.
 */
async function preparePrimaryDamage(
	card: DamageCard,
	found: PrimaryDamageRoll,
	newRoll: DamageRoll,
	entries: IncomingReactionEntry[],
	added: readonly RollChange[],
): Promise<PreparedReroll> {
	const { activation, nodes, damageNode } = found;
	const serialized = damageNode.roll as unknown as DamageRoll.SerializedData;

	const oldKeys =
		serialized && typeof DamageRoll.fromData === 'function' ? critDiceKeysOf(serialized) : [];
	const usedElsewhere = (newRoll.critDiceKeys?.() ?? []).filter((key) => {
		const spec = newRoll.options.critDice?.find((each) => each.key === key);
		return (
			!oldKeys.includes(key) && spec?.oncePerTurn && usedThisTurn(card.attacker() as Actor, key)
		);
	});
	for (const key of usedElsewhere) newRoll.dropCritDice(key);

	const forcedMiss = newRoll.options.forceMiss === true;
	const carried = await carryFoldedSpendsAcrossReroll(
		newRoll.toJSON() as Record<string, unknown>,
		entries,
		{ outcome: newRoll, forcedMiss },
	);

	const roll = appendExtraDamageToRoll(carried.roll, extraDamageChanges(card, added));
	damageNode.discardedRoll = serialized;
	damageNode.roll = roll;
	const keptWeapon = newRoll.options?.dualWieldSelf;
	if (keptWeapon?.damageType) {
		(damageNode as { damageType?: string }).damageType = keptWeapon.damageType;
	}
	activation.effects = reconstructEffectsTree(nodes) as unknown[];

	const rollsSource = replaceDamageRollInRollsSource(card.rollsSource(), roll);
	const outcome = { activation, isCritical: newRoll.isCritical, isMiss: newRoll.isMiss };

	return {
		context: damageRollContext(card, newRoll, forcedMiss),
		entries: carried.entries,
		write: async (changes) => {
			const recoveryChange = rerollRecoveryChange(
				card.system(),
				newRoll,
				changes.discardedCritTriggers,
			);
			await card.update({
				rolls: rollsSource,
				system: {
					...outcome,
					incomingReactions: changes.incomingReactions,
					rerolls: changes.rerolls,
					rollChanges: changes.rollChanges,
					discardedCritTriggers: changes.discardedCritTriggers,
					pendingKeep: null,
					...card.movementOfferChanges(outcome),
				},
			});
			await card.followChargeRecovery(recoveryChange);
			const actor = card.attacker() as Actor | null;
			for (const key of oldKeys) {
				if (!newRoll.critDiceKeys?.().includes(key)) await clearTurnUse(actor, key);
			}
			await spendCritDiceUses(actor, newRoll);
		},
	};
}

function primaryDamageReroll(
	card: DamageCard,
	found: PrimaryDamageRoll,
): RerollableRoll<DamageRoll> {
	const previous = found.damageNode.roll as unknown as DamageRoll.SerializedData;
	return {
		slot: found.damageNode.id,
		replaced: previous,
		previousResult: primaryDieResult(previous),
		statChoices: (limit) => attackStatChoices(previous, limit),
		withStat: (target, stat, limit) => {
			if (!attackStatChoices(previous, limit).some((choice) => choice.stat === stat)) return null;
			const formula = previous.originalFormula ?? previous.formula ?? '';
			const from = statToSwap(formula, limit);
			if (!from) return null;
			return {
				...target,
				replaced: { ...target.replaced, originalFormula: swapStatInFormula(formula, from, stat) },
			};
		},
		// The new roll keeps the data of the roll it replaces.
		makeRoll: async (formula, options) => {
			const roll = new DamageRoll(
				formula,
				(previous.data ?? {}) as DamageRoll.Data,
				options as unknown as DamageRoll.Options,
			);
			await roll.evaluate();
			return roll;
		},
		// Without its folded spends and extra damage: the reroll folds them in again.
		current: () => {
			const roll = DamageRoll.fromData(
				removeFlavoredBonusesFromRoll(
					foundry.utils.deepClone(previous) as unknown as Record<string, unknown>,
					(card.system().incomingReactions ?? []).filter(isFoldedSpend).length +
						extraDamageChanges(card).length,
				) as unknown as DamageRoll.SerializedData,
			);
			roll.options = withoutCannotMiss(
				roll.options as unknown as Record<string, unknown>,
			) as unknown as typeof roll.options;
			return roll;
		},
		keepChoice: (roll, added) => {
			const shown = roll as { total?: number; isCritical?: boolean; isMiss?: boolean };
			const folded = (card.system().incomingReactions ?? [])
				.filter(isFoldedSpend)
				.reduce((sum, entry) => sum + (entry.usedAmount ?? 0), 0);
			const extra = extraDamageChanges(card, added).reduce((sum, change) => sum + change.value, 0);
			return {
				total: (Number(shown.total) || 0) + folded + extra,
				outcome: shown.isCritical ? 'crit' : shown.isMiss ? 'miss' : 'hit',
			};
		},
		foldRollChanges: (added) => {
			const applied = new Set(extraDamageChanges(card).map((change) => change.key));
			const fresh = extraDamageChanges(card, added).filter((change) => !applied.has(change.key));
			if (fresh.length < 1) return null;
			const roll = appendExtraDamageToRoll(previous as unknown as Record<string, unknown>, fresh);
			found.damageNode.roll = roll;
			found.activation.effects = reconstructEffectsTree(found.nodes) as unknown[];
			return {
				rolls: replaceDamageRollInRollsSource(card.rollsSource(), roll),
				activation: found.activation,
			};
		},
		prepare: (roll, entries, added) =>
			preparePrimaryDamage(card, found, roll, entries, added ?? []),
	};
}

/** The roll target of an activation card: its primary damage roll. */
function damageCardRollTarget(card: DamageCard): RerollRollTarget<DamageRoll> {
	return {
		context: () => {
			const system = card.system();
			return {
				...damageRollContext(card, system, isForcedMiss(findPrimaryDamageRoll(system))),
				card: {
					total: 0,
					changes: resultChangesOf(system),
					roller: card.attacker(),
					damageApplied: system.damageApplied === true,
				},
			};
		},
		findRoll: () => {
			const found = findPrimaryDamageRoll(card.system());
			return found ? primaryDamageReroll(card, found) : null;
		},
	};
}

/** The target-side entries `targets` give this card's roll. */
function targetSideEntries(card: DamageCard, targets: readonly string[]): IncomingReactionEntry[] {
	const system = card.system();
	const found = findPrimaryDamageRoll(system);
	if (!found) return [];
	const context = damageRollContext(card, system, isForcedMiss(found));
	return collectRerollEntries({
		...context,
		targets: targets.map((tokenUuid) => ({
			tokenUuid,
			actor: (fromUuidSync(tokenUuid) as { actor?: RerollingActor | null } | null)?.actor,
		})),
	}).manual.filter((entry) => entry.side === 'target');
}

/**
 * The target-side no-damage entries `targets` give this card. The stamp at the roll
 * knows no target on an area or a roll with two or more targets, and targets can come later.
 */
function noDamageEntries(card: DamageCard, targets: readonly string[]): IncomingReactionEntry[] {
	return targetSideEntries(card, targets).filter((entry) => entry.use === 'result');
}

/**
 * After an Interpose: the no-damage entries of `targets`, and every target-side
 * entry of the new target, who was not a target when the roll was made.
 */
function interposeEntries(
	card: DamageCard,
	targets: readonly string[],
	newTarget: string,
): IncomingReactionEntry[] {
	return targetSideEntries(card, targets).filter(
		(entry) => entry.use === 'result' || entry.targetTokenUuid === newTarget,
	);
}

export {
	damageCardRollTarget,
	damageRollContext,
	interposeEntries,
	noDamageEntries,
	type DamageCard,
};
