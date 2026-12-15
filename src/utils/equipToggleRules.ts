import type { RuleSource } from '#types/ruleSource.d.ts';
import { isNonEquippableObject } from './equippableObjectTypes.js';

type RuleClassLike = { worksWhileNotEquipped?: boolean } | undefined;

function worksWhileNotEquipped(type: string): boolean {
	const classes = CONFIG.NIMBLE?.ruleDataModels as Record<string, RuleClassLike> | undefined;
	return classes?.[type]?.worksWhileNotEquipped === true;
}

/**
 * The rules of an object after its equip toggle: on when equipped, off when not. On a non-equippable
 * object, a rule type that works while not equipped stays on, so a stowed wand keeps its spell and charges.
 */
export function equipToggleRules(
	item: { type: string; system?: unknown },
	rules: readonly RuleSource[],
	equipped: boolean,
): RuleSource[] {
	const nonEquippable = isNonEquippableObject(item);
	return rules.map((rule) => ({
		...rule,
		disabled: nonEquippable && worksWhileNotEquipped(rule.type) ? false : !equipped,
	}));
}
