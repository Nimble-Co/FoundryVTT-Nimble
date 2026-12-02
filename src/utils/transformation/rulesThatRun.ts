import type { FormNumberRow } from '../../models/activeEffect/nimbleEffectChoices.js';
import { currentForm, type FormHolder, isWithoutItsForm } from './currentForm.js';
import { type UsableItem, unusableReason } from './unusableReason.js';

/** The number that each rule type adds to. A number that the Form keeps, or compares, keeps its rules. */
const NUMBER_OF_RULE: Partial<Record<string, FormNumberRow>> = {
	armorClass: 'armor',
	speedBonus: 'speeds',
	grantMovement: 'speeds',
	maxHpBonus: 'hp',
	savingThrowBonus: 'saves',
	savingThrowRollMode: 'saves',
	damageReduction: 'defenses',
};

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
 * The rules of `item` on `actor` that run now. A part of a Form that is not on has none. An Unusable item
 * keeps only the rules of a number that the Form keeps or that is always its own, and its pool rules.
 */
export function rulesThatRun<Rule extends { type?: string }>(
	actor: FormHolder | null | undefined,
	item: UsableItem,
	rules: Iterable<Rule>,
): Rule[] {
	const holder = actor ?? {};
	if (isWithoutItsForm(item, holder)) return [];
	const all = [...rules];
	const form = currentForm(holder);
	if (!form || !unusableReason(holder, item)) return all;
	return all.filter(({ type = '' }) => {
		if (ALWAYS_RUN.has(type)) return true;
		const row = NUMBER_OF_RULE[type];
		return !!row && form.numbers[row] !== 'form';
	});
}
