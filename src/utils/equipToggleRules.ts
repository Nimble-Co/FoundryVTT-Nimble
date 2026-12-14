import type { RuleSource } from '#types/ruleSource.d.ts';
import { isNonEquippableObject } from './equippableObjectTypes.js';

type RuleClassLike = { worksWhileHeld?: boolean } | undefined;

function worksWhileHeld(type: string): boolean {
	const classes = CONFIG.NIMBLE?.ruleDataModels as Record<string, RuleClassLike> | undefined;
	return classes?.[type]?.worksWhileHeld === true;
}

/**
 * The rules of an object after its equip toggle: on when equipped, off when not. On a held object,
 * a rule type that works while held stays on, so a stowed wand keeps its spell and charges.
 */
export function equipToggleRules(
	item: { type: string; system?: unknown },
	rules: readonly RuleSource[],
	equipped: boolean,
): RuleSource[] {
	const held = isNonEquippableObject(item);
	return rules.map((rule) => ({
		...rule,
		disabled: held && worksWhileHeld(rule.type) ? false : !equipped,
	}));
}
