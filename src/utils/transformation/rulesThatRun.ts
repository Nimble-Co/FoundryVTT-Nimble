import type { FormNumberRow } from '../../models/activeEffect/nimbleEffectChoices.js';
import { currentForm, type FormEffect, isWithoutItsForm } from './currentForm.js';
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

/** The rules that shape pools. Pool code reads them, and a pool must not lose charges in a Form. */
const POOL_RULES = new Set(['chargePool', 'dicePool', 'poolMaxBonus', 'modifyPool']);

/**
 * The rules of `item` on `actor` that run now. A part of a Form that is not on has none. An Unusable item
 * keeps only the rules of a number that the Form keeps, and its pool rules.
 */
export function rulesThatRun<Rule extends { type?: string }>(
	actor: { effects?: Iterable<FormEffect> } | null | undefined,
	item: UsableItem,
	rules: Iterable<Rule>,
): Rule[] {
	const holder = { effects: actor?.effects ?? [] };
	if (isWithoutItsForm(item, holder)) return [];
	const all = [...rules];
	const form = currentForm(holder);
	if (!form || !unusableReason(holder, item)) return all;
	return all.filter(({ type = '' }) => {
		if (POOL_RULES.has(type)) return true;
		const row = NUMBER_OF_RULE[type];
		return !!row && form.numbers[row] !== 'form';
	});
}
