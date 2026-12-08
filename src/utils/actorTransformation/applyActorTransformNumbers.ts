import { SAVE_KEYS } from '../../models/activeEffect/nimbleEffectChoices.js';
import { actorNumbers, type NumberedSystem } from './actorNumbers.js';
import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';
import { resolveActorTransformNumbers } from './resolveActorTransformNumbers.js';

interface HeroArmor {
	value: number;
	components: { mode: string; value: number }[];
}

export interface NumberedActor extends ActorTransformHolder {
	system: NumberedSystem;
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
export function applyActorTransformNumbers(actor: NumberedActor): void {
	const form = currentActorTransform(actor);
	if (!form?.stats) return;
	const { attributes, savingThrows } = actor.system;
	const next = resolveActorTransformNumbers(actorNumbers(actor.system), form.stats, form.numbers);
	for (const key of SAVE_KEYS) {
		const save = savingThrows?.[key];
		if (!save) continue;
		save.mod = next.saves[key].mod;
		save.defaultRollMode = next.saves[key].rollMode;
	}
	if (attributes.movement) Object.assign(attributes.movement, next.speeds);
	if (next.armor.kind === 'monster' && isHeroArmor(attributes.armor)) {
		defendFromZero(attributes.armor);
	}
}
