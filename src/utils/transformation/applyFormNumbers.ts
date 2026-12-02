import {
	type FormNumberChoice,
	SAVE_KEYS,
	SPEED_TYPES,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import type { SaveNumber } from './creatureStats.js';
import { currentForm, type FormHolder } from './currentForm.js';

interface PreparedSave {
	mod: number;
	defaultRollMode: number;
}

interface HeroArmor {
	value: number;
	components: { mode: string; value: number }[];
}

export interface NumberedActor extends FormHolder {
	system: {
		attributes: { armor?: unknown; movement?: Partial<Record<string, number>> };
		savingThrows?: Partial<Record<string, PreparedSave>>;
	};
}

function chosen(own: number, theirs: number, choice: FormNumberChoice): number {
	if (choice === 'form') return theirs;
	return choice === 'higher' ? Math.max(own, theirs) : own;
}

/** Use higher takes the higher number and the better roll, each on its own. */
function formSave(own: SaveNumber, theirs: SaveNumber, choice: FormNumberChoice): SaveNumber {
	return {
		mod: chosen(own.mod, theirs.mod, choice),
		rollMode: chosen(own.rollMode, theirs.rollMode, choice),
	};
}

const isHeroArmor = (armor: unknown): armor is HeroArmor =>
	typeof armor === 'object' && armor !== null && Array.isArray((armor as HeroArmor).components);

/** A hero in monster armor Defends with 0 plus the armor bonuses that are on. */
function defendFromZero(armor: HeroArmor): void {
	armor.value = armor.components
		.filter(({ mode }) => mode === 'add')
		.reduce((sum, { value }) => sum + value, 0);
}

/**
 * The last step of preparing an actor in a Form. The saves, the speeds and a hero's monster armor go
 * on top of the actor's prepared numbers, so Use higher compares the full own number, and no later
 * step changes them. The size, resistances and a monster's armor are changes of the Form's effect.
 */
export function applyFormNumbers(actor: NumberedActor): void {
	const form = currentForm(actor);
	const stats = form?.stats;
	if (!form || !stats) return;
	const { numbers } = form;
	const { attributes, savingThrows } = actor.system;
	for (const key of SAVE_KEYS) {
		const own = savingThrows?.[key];
		if (!own || !stats.saves) continue;
		const next = formSave(
			{ mod: own.mod, rollMode: own.defaultRollMode },
			stats.saves[key],
			numbers.saves,
		);
		own.mod = next.mod;
		own.defaultRollMode = next.rollMode;
	}
	const { movement } = attributes;
	for (const type of SPEED_TYPES) {
		if (movement) movement[type] = chosen(movement[type] ?? 0, stats.speeds[type], numbers.speeds);
	}
	if (numbers.armor === 'form' && stats.armor && isHeroArmor(attributes.armor)) {
		defendFromZero(attributes.armor);
	}
}
