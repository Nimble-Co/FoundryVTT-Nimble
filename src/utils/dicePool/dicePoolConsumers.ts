import { rulesThatRun } from '../transformation/rulesThatRun.js';
import { type UsableItem, unusableReason } from '../transformation/unusableReason.js';
import { DicePoolRuleConfig } from './dicePoolRuleConfig.js';
import { isCharacterActor, normalizeIdentifier, resolveFormulaToInteger } from './helpers.js';
import type {
	CharacterActorLike,
	DiceAttackDeliveryFilter,
	DiceCardOfferTrigger,
	DiceConsumerRuleLike,
	DicePoolRuleAny,
	DicePoolState,
	RuleBackedItem,
} from './types.js';

type DicePoolConsumer = {
	itemId: string;
	itemName: string;
	itemImg: string | null;
	itemDescription: string;
	ruleId: string;
	ruleLabel: string;
	cost: string;
	effectFormula: string | null;
	effectType: string;
	selectionOutcome: string;
	/** Damage type a card offer's bonus deals; '' inherits the attack's own */
	damageType: string;
	/** Set when the spend is offered on the attack card instead of the sheet */
	cardOffer: DiceCardOfferTrigger | null;
	/** Narrows a card offer to melee or ranged attacks; null = unrestricted */
	bonusOnAttackDelivery: DiceAttackDeliveryFilter | null;
};

/** A spend that only consumes dice, without an outcome on them or a given effect. */
function isPlainSpend(
	consumer: Pick<DicePoolConsumer, 'selectionOutcome' | 'effectType'>,
): boolean {
	return consumer.selectionOutcome === 'consume' && consumer.effectType !== 'giveEffect';
}

/**
 * How many dice a consumer may act on: its cost for a transforming outcome or a given effect, so a
 * "change 1 die" feature offers exactly one pick; null for a plain spend ("expend 1 or more").
 */
function dicePoolConsumerSelectionCap(
	actor: CharacterActorLike,
	consumer: Pick<DicePoolConsumer, 'selectionOutcome' | 'effectType' | 'cost'>,
): number | null {
	if (isPlainSpend(consumer)) return null;
	return Math.max(1, resolveFormulaToInteger(actor, consumer.cost));
}

/** Narrow a stored `cardOffer` to a trigger the executor knows, else null. */
function toCardOfferTrigger(value: unknown): DiceCardOfferTrigger | null {
	return DicePoolRuleConfig.cardOfferTriggers.includes(value as DiceCardOfferTrigger)
		? (value as DiceCardOfferTrigger)
		: null;
}

function readEffectFormula(consumer: DiceConsumerRuleLike): string | null {
	const value = (consumer as { effectFormula?: unknown }).effectFormula;
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

type ConsumerModifier = {
	effectTypeFilter: string;
	appendFormula: string;
};

/**
 * Collect enabled `modifyConsumer` rules across the actor that target the
 * given pool. Identifiers are only unique within a scope, so both the
 * identifier and the scope must match, exactly as consumer matching does.
 * Rule predicates are respected via `appliesTo()`. Sorted by rule priority so
 * appended formulas compose in a stable order.
 */
function getConsumerModifiers(
	actor: CharacterActorLike,
	poolIdentifier: string,
	poolScope: string,
): ConsumerModifier[] {
	const modifiers: Array<ConsumerModifier & { priority: number }> = [];

	for (const item of actor.items.contents) {
		const ruleBackedItem = item as RuleBackedItem;
		const rules = ruleBackedItem.rules;
		if (!rules) continue;

		for (const rawRule of rulesThatRun(actor, item as UsableItem, rules.values())) {
			const rule = rawRule as {
				type?: string;
				disabled?: boolean;
				poolIdentifier?: string;
				poolScope?: string;
				effectTypeFilter?: string;
				appendFormula?: string;
				priority?: number;
				appliesTo?: () => boolean;
			};
			if (rule.type !== 'modifyConsumer' || rule.disabled) continue;
			if (normalizeIdentifier(rule.poolIdentifier) !== poolIdentifier) continue;
			if ((rule.poolScope ?? 'item') !== poolScope) continue;
			if (typeof rule.appliesTo === 'function' && !rule.appliesTo()) continue;

			const appendFormula = typeof rule.appendFormula === 'string' ? rule.appendFormula.trim() : '';
			if (appendFormula.length < 1) continue;

			modifiers.push({
				effectTypeFilter: typeof rule.effectTypeFilter === 'string' ? rule.effectTypeFilter : '',
				appendFormula,
				priority: rule.priority ?? 0,
			});
		}
	}

	return modifiers.sort((a, b) => a.priority - b.priority);
}

/**
 * Append matching modifier formulas to a consumer's effect formula. Each
 * matching modifier contributes `+ (<appendFormula>)`.
 */
function applyConsumerModifiers(
	effectFormula: string,
	effectType: string,
	modifiers: ConsumerModifier[],
): string {
	let formula = effectFormula;
	for (const modifier of modifiers) {
		if (modifier.effectTypeFilter.length > 0 && modifier.effectTypeFilter !== effectType) continue;
		formula = `${formula} + (${modifier.appendFormula})`;
	}
	return formula;
}

/**
 * Enumerate manual-mode `diceConsumer` rules across the actor that target the
 * given pool. Used by the DicePoolPanel to populate its feature list:
 * features the player can pick when committing dice from the pool.
 *
 * Filters:
 *   - rule.type === 'diceConsumer' && !rule.disabled
 *   - rule.mode === 'manual'
 *   - rule.poolIdentifier matches pool.identifier
 *   - rule.poolScope matches pool.scope
 *   - the consumer has something for the panel to do: an effectFormula to
 *     evaluate, an effect to give, or a selection outcome that transforms the
 *     picked dice.
 *     Formula-less consumers that only spend have no UX hook to advertise —
 *     they spend silently via the sheet's per-die click.
 */
function getDicePoolConsumers(
	actor: Actor | null | undefined,
	pool: DicePoolState,
	/** `includeUnusable` finds the consumers of Unusable items too, only to give back dice they spent before. */
	options: { includeCardOffers?: boolean; includeUnusable?: boolean } = {},
): DicePoolConsumer[] {
	if (!isCharacterActor(actor)) return [];

	const characterActor = actor as CharacterActorLike;
	const poolIdentifier = normalizeIdentifier(pool.identifier);
	if (poolIdentifier.length < 1) return [];

	const consumers: DicePoolConsumer[] = [];
	const consumerModifiers = getConsumerModifiers(characterActor, poolIdentifier, pool.scope);

	for (const item of characterActor.items.contents) {
		const ruleBackedItem = item as RuleBackedItem;
		const rules = ruleBackedItem.rules;
		if (!rules) continue;
		if (!options.includeUnusable && unusableReason(characterActor, item as UsableItem)) continue;

		for (const [ruleId, rawRule] of rules.entries()) {
			const rule = rawRule as DicePoolRuleAny;
			if (rule.type !== 'diceConsumer' || rule.disabled) continue;
			const consumer = rule as DiceConsumerRuleLike;
			if (consumer.mode !== 'manual') continue;
			if (normalizeIdentifier(consumer.poolIdentifier) !== poolIdentifier) continue;
			if ((consumer.poolScope ?? 'item') !== pool.scope) continue;
			// A consumer that opted into a chat-card offer is spent from the card
			// the spend modifies, not from the sheet panel, where it would be
			// ungated by the attack's outcome. The card executor asks for them
			// explicitly.
			if (!options.includeCardOffers && (consumer as { cardOffer?: unknown }).cardOffer) continue;
			// Predicates gate availability the same way they do for modifiers; a
			// consumer whose predicate fails must not be offered.
			if (typeof rule.appliesTo === 'function' && !rule.appliesTo()) continue;

			const selectionOutcome =
				typeof (consumer as { selectionOutcome?: unknown }).selectionOutcome === 'string' &&
				(consumer as { selectionOutcome: string }).selectionOutcome.length > 0
					? (consumer as { selectionOutcome: string }).selectionOutcome
					: 'consume';

			const effectType =
				typeof consumer.effectType === 'string' && consumer.effectType.length > 0
					? consumer.effectType
					: 'generic';
			const baseEffectFormula = readEffectFormula(consumer);
			if (baseEffectFormula === null && isPlainSpend({ selectionOutcome, effectType })) continue;
			const effectFormula =
				baseEffectFormula === null
					? null
					: applyConsumerModifiers(baseEffectFormula, effectType, consumerModifiers);

			consumers.push({
				itemId: String(item.id),
				itemName: String(item.name ?? ''),
				itemImg: typeof item.img === 'string' ? item.img : null,
				itemDescription:
					typeof (item as unknown as { system?: { description?: unknown } }).system?.description ===
					'string'
						? (item as unknown as { system: { description: string } }).system.description
						: '',
				ruleId: String(ruleId),
				ruleLabel:
					typeof (rule as { label?: unknown }).label === 'string'
						? (rule as { label: string }).label
						: '',
				cost: typeof consumer.cost === 'string' ? consumer.cost : '1',
				effectFormula,
				effectType,
				selectionOutcome,
				damageType: typeof consumer.damageType === 'string' ? consumer.damageType : '',
				cardOffer: toCardOfferTrigger(consumer.cardOffer),
				bonusOnAttackDelivery:
					typeof consumer.bonusOnAttackDelivery === 'string'
						? (consumer.bonusOnAttackDelivery as DiceAttackDeliveryFilter)
						: null,
			});
		}
	}

	return consumers.sort((a, b) => a.itemName.localeCompare(b.itemName));
}

export { dicePoolConsumerSelectionCap, getDicePoolConsumers };
export type { DicePoolConsumer };
