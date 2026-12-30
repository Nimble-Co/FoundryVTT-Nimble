import type { ActorTransformNumberRow } from '../../models/activeEffect/nimbleEffectChoices.js';
import {
	type ActorTransformHolder,
	type CurrentActorTransform,
	currentActorTransform,
} from './currentActorTransform.js';
import { ACTOR_TRANSFORM_ENDED_REASON, type UsableItem } from './unusableReason.js';

/** The number that each rule type adds to. A number that the Form keeps, or compares, keeps its rules. */
const NUMBER_OF_RULE: Partial<Record<string, ActorTransformNumberRow>> = {
	armorClass: 'armor',
	speedBonus: 'speeds',
	grantMovement: 'speeds',
	maxHpBonus: 'hp',
	savingThrowBonus: 'saves',
	savingThrowRollMode: 'saves',
	damageReduction: 'defenses',
};

/** A replaced feature keeps its pools, so no stored charge is cut while it is replaced. */
const POOL_RULES = new Set(['chargePool', 'dicePool', 'poolMaxBonus', 'modifyPool']);

/**
 * Rules that always run: the numbers that are always the actor's own (ability scores, skills, Wounds and
 * Hit Dice), and the rules that shape pools, so no stored value is cut in a Form.
 */
const ALWAYS_RUN = new Set([
	'abilityBonus',
	'skillBonus',
	'maxWounds',
	'maxHitDice',
	'incrementHitDice',
	'chargePool',
	'dicePool',
	'poolMaxBonus',
	'modifyPool',
]);

/**
 * The rules of `item` on `actor` that run now, from the item's prepared `unusable`. A part of a Form that is
 * not on has none. An Unusable item keeps only the rules of a number that the Form keeps or that is always
 * its own, and its pool rules. A replaced feature keeps only its pool rules. Data preparation gives the
 * `form` it found; other readers leave it out.
 */
export function rulesThatRun<Rule extends { type?: string }>(
	actor: ActorTransformHolder | null | undefined,
	item: UsableItem,
	rules: Iterable<Rule>,
	form?: CurrentActorTransform | null,
): Rule[] {
	if (item.unusable === ACTOR_TRANSFORM_ENDED_REASON) return [];
	const all = [...rules];
	if (item.replacedBy) return all.filter(({ type = '' }) => POOL_RULES.has(type));
	if (!item.unusable) return all;
	const numbers = (form === undefined ? currentActorTransform(actor ?? {}) : form)?.numbers;
	return all.filter(({ type = '' }) => {
		if (ALWAYS_RUN.has(type)) return true;
		const row = NUMBER_OF_RULE[type];
		return !!row && !!numbers && numbers[row] !== 'form';
	});
}
