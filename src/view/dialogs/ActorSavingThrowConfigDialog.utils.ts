import {
	type ActorTransformHolder,
	currentActorTransform,
} from '#utils/actorTransformation/currentActorTransform.js';
import calculateSavingThrowRollModes, {
	type ClassSavingThrowDefaults,
	type SavingThrowRollModeRuleData,
} from '#utils/rolls/calculateSavingThrowRollModes.js';

interface RuleBearingItem {
	name?: string;
	rules: { values(): Iterable<SavingThrowRollModeRuleData> };
}

/**
 * The default roll mode every save would carry from the class defaults plus the actor's
 * `savingThrowRollMode` rules. This is what the "Reset to Class Defaults" button writes,
 * and what the button's visibility is decided against.
 *
 * `situationalRollMode` rules never reach the calculation: they are a separate rule type,
 * offered per roll in the check roll dialog rather than stored on the actor.
 */
export function calculateDefaultRollModes(
	items: Iterable<RuleBearingItem>,
	classSavingThrows: ClassSavingThrowDefaults,
	savingThrowKeys: string[],
): Record<string, number> {
	const rules = [...items].flatMap((item) => [...item.rules.values()]);

	return calculateSavingThrowRollModes(rules, classSavingThrows, savingThrowKeys);
}

type SavingThrows = Partial<Record<string, { defaultRollMode?: number }>>;

interface SaveConfigActor extends ActorTransformHolder {
	items: Iterable<RuleBearingItem>;
	system?: { savingThrows?: SavingThrows };
	_source?: { system?: { savingThrows?: SavingThrows } };
}

/**
 * The stored default roll modes differ from what "Reset to Class Defaults" writes, so the button shows.
 * In a Form this reads the stored roll modes, because the Form's saves go over the prepared ones.
 */
export function rollModesDifferFromDefaults(
	actor: SaveConfigActor,
	classSavingThrows: ClassSavingThrowDefaults,
	savingThrowKeys: string[],
): boolean {
	const expected = calculateDefaultRollModes(actor.items, classSavingThrows, savingThrowKeys);
	const saves = (currentActorTransform(actor) ? actor._source : actor)?.system?.savingThrows ?? {};
	return savingThrowKeys.some((key) => (saves[key]?.defaultRollMode ?? 0) !== expected[key]);
}
