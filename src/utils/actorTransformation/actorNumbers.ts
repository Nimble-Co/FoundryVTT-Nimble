import type { SaveKeyType } from '#types/saveKey.d.ts';
import { SAVE_KEYS, SPEED_TYPES } from '../../models/activeEffect/nimbleEffectChoices.js';
import { monsterArmorOf } from '../actor/monsterArmorOf.js';
import type { ActorTransformSaves, ActorTransformSpeeds } from './creatureStats.js';
import type { ActorNumbers } from './resolveActorTransformNumbers.js';

/** The prepared data that the numbers of a Form read and change. */
export interface NumberedSystem {
	attributes: {
		armor?: unknown;
		movement?: Partial<ActorTransformSpeeds>;
		damageResistances?: string[];
		damageImmunities?: string[];
		damageVulnerabilities?: string[];
	};
	savingThrows?: Partial<Record<SaveKeyType, { mod: number; defaultRollMode?: number }>>;
}

/** The full own numbers of an actor, from its prepared data. */
export function actorNumbers({ attributes, savingThrows }: NumberedSystem): ActorNumbers {
	const { armor, movement } = attributes;
	const type = monsterArmorOf(armor);
	return {
		armor: type
			? { kind: 'monster', type }
			: { kind: 'hero', value: (armor as { value?: number } | undefined)?.value ?? 0 },
		saves: Object.fromEntries(
			SAVE_KEYS.map((key) => [
				key,
				{ mod: savingThrows?.[key]?.mod ?? 0, rollMode: savingThrows?.[key]?.defaultRollMode ?? 0 },
			]),
		) as ActorTransformSaves,
		speeds: Object.fromEntries(
			SPEED_TYPES.map((speed) => [speed, movement?.[speed] ?? 0]),
		) as ActorTransformSpeeds,
		defenses: {
			resistances: [...(attributes.damageResistances ?? [])],
			immunities: [...(attributes.damageImmunities ?? [])],
			vulnerabilities: [...(attributes.damageVulnerabilities ?? [])],
		},
	};
}
