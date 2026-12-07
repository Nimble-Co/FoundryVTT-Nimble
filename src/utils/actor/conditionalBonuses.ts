import type { ConditionalBonusRule } from '../../models/rules/conditionalBonus.js';
import { hasRuleCharge, rulePoolState } from '../chargePool/ruleChargeGate.js';
import {
	type AttackActivation,
	type AttackDelivery,
	deliveryOfAttack,
} from '../damage/attackDelivery.js';
import { identifierOf } from '../documents/itemIdentifier.js';
import localize from '../localize.js';
import { type ArmoredActor, actorArmorType } from './actorArmorType.js';
import { countedMarkTags, getToggledTargetTags } from './toggledEffects.js';

/**
 * Discovery + target-domain helpers for the `conditionalBonus` rule. The activation
 * dialog uses these to surface the player's per-attack choice (advantage vs. bonus
 * damage) and the activation manager applies the picked effect to the roll.
 */

interface ConditionalBonusOption {
	/**
	 * Stable per-attack key for the dialog's choice map and `{#each}`. Rule ids are only
	 * unique within an item, so two copies of the same item (or copy-pasted homebrew)
	 * would collide on `rule.id` alone; scoping by the owning item's uuid keeps them
	 * distinct.
	 */
	key: string;
	label: string;
	/** The document of the rule, for a link on the card. */
	itemUuid?: string;
	advantage: number;
	/** Resolved numeric damage (null when dice-based or no damage offered). */
	damageValue: number | null;
	/** Raw dice damage formula (null when numeric or no damage offered). */
	damageFormula: string | null;
	damageType: string;
	/** The item of the attack doubles this bonus. */
	doubled?: boolean;
	/** The identifier of the item whose damage this is: it rolls as its own damage step. */
	fromItemIdentifier?: string;
	/** The roll window starts on this bonus. */
	startsChosen: boolean;
	/** The charge pool that choosing the bonus spends one charge of. */
	charge?: ConditionalBonusCharge;
}

interface ConditionalBonusCharge {
	poolId: string;
	label: string;
	current: number;
	/** The sheet hides the pool, so the window shows no spend line for it. */
	hidden: boolean;
}

interface AttackingActor {
	type?: string | null;
	items?: unknown;
	rules?: unknown[];
	getFlag(scope: string, key: string): unknown;
}

interface TargetActor {
	uuid?: string | null;
	getTargetDomain?: () => Set<string>;
}

interface ActivationItem {
	type?: string;
	identifier?: string;
	system?: { identifier?: string; activation?: AttackActivation };
}

/**
 * Builds the target domain used to evaluate conditional-bonus target conditions: the
 * target's own `target:*` tags plus any relational `target:<flagKey>` tags the attacker
 * has placed on this target (e.g. `target:quarry`). Mirrors the manager's roll-time
 * domain so the dialog choice matches what actually applies.
 */
function buildTargetDomain(
	attacker: AttackingActor | null | undefined,
	targetActor: TargetActor | null | undefined,
	delivery?: AttackDelivery,
): Set<string> {
	const domain = new Set<string>(targetActor?.getTargetDomain?.() ?? []);
	for (const tag of getToggledTargetTags(attacker, targetActor)) domain.add(tag);
	if (targetActor) for (const tag of countedMarkTags(attacker, delivery)) domain.add(tag);
	return domain;
}

/**
 * The attack's item, or the weapon it attacks with, asks to double the damage. Heroes and
 * monsters with no armor have none.
 */
function doublesDamage(
	rule: ConditionalBonusRule,
	item: ActivationItem,
	targetActor: TargetActor | null | undefined,
	weapon: { identifier?: string } | null | undefined,
): boolean {
	const sources = [item.identifier, weapon?.identifier].filter(Boolean);
	const entry = rule.doubleFor?.find((each) => sources.includes(each.source));
	if (!entry) return false;
	if (!entry.onlyNoArmor) return true;
	const armor = targetActor ? actorArmorType(targetActor as unknown as ArmoredActor) : null;
	return armor !== 'medium' && armor !== 'heavy';
}

/** The pool a bonus spends a charge of, null for none, false when it has no charge left. */
function chargeOf(
	attacker: AttackingActor,
	identifier: string | undefined,
): ConditionalBonusCharge | null | false {
	const id = identifier?.trim() ?? '';
	if (!id) return null;
	const actor = attacker as unknown as Actor;
	if (!hasRuleCharge(actor, id)) return false;
	const pool = rulePoolState(actor, id);
	if (!pool) return null;
	return { poolId: pool.key, label: pool.label, current: pool.current, hidden: pool.hidden };
}

/**
 * Returns the conditional bonuses currently offered to `attacker` for an attack with
 * `item` against `targetActor`. A bonus is offered when its self-predicate passes, its
 * delivery/source matches the attack, its target condition matches, and it grants at
 * least one of advantage or damage. `weapon` is the weapon an ability attacks with.
 * `origin` is the identifier of the feature the attack is made through; by default the item.
 */
function getActiveConditionalBonuses(
	attacker: AttackingActor | null | undefined,
	item: ActivationItem | null | undefined,
	targetActor: TargetActor | null | undefined,
	weapon?: { identifier?: string } | null,
	origin?: string,
): ConditionalBonusOption[] {
	if (!attacker || !item) return [];

	const rules = (attacker.rules ?? []) as ConditionalBonusRule[];
	const delivery = deliveryOfAttack(item.system?.activation, attacker, item);
	// Anything that isn't a spell is treated as a weapon source, so feature and
	// monster-attack activations also satisfy a `source: "weapon"` restriction. Fine
	// for the current rules; a future author wanting to distinguish them will need a
	// finer source mapping here.
	const source = item.type === 'spell' ? 'spell' : 'weapon';
	const targetDomain = buildTargetDomain(attacker, targetActor, delivery);

	const options: ConditionalBonusOption[] = [];
	for (const rule of rules) {
		if (rule.type !== 'conditionalBonus') continue;
		if (!rule.appliesTo()) continue;
		if (!rule.matchesAttack(delivery, source, origin ?? identifierOf(item))) continue;
		if (!rule.matchesTarget(targetDomain)) continue;
		if (!rule.offersAdvantage() && !rule.offersDamage()) continue;
		const charge = chargeOf(attacker, rule.chargePoolIdentifier);
		if (charge === false) continue;

		const damage = rule.resolveDamage();
		const doubled = doublesDamage(rule, item, targetActor, weapon);
		options.push({
			key: `${rule.parentDocument?.uuid ?? ''}:${rule.id}`,
			label:
				rule.label || rule.parentDocument?.name || localize('NIMBLE.ruleTypes.conditionalBonus'),
			itemUuid: rule.parentDocument?.uuid ?? '',
			advantage: rule.offersAdvantage() ? rule.advantage : 0,
			damageValue: damage.value === null ? null : damage.value * (doubled ? 2 : 1),
			damageFormula: damage.formula && doubled ? `(${damage.formula})*2` : damage.formula,
			damageType: damage.damageType ?? rule.damageType ?? '',
			...(doubled ? { doubled } : {}),
			...(damage.fromItemIdentifier ? { fromItemIdentifier: damage.fromItemIdentifier } : {}),
			startsChosen: rule.startsChosen !== false,
			...(charge ? { charge } : {}),
		});
	}

	return options;
}

export {
	type ConditionalBonusCharge,
	type ConditionalBonusOption,
	buildTargetDomain,
	getActiveConditionalBonuses,
};
