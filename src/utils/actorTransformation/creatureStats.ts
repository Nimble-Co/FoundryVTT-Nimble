import type { SaveKeyType } from '#types/saveKey.d.ts';
import {
	type MonsterArmorType,
	SAVE_KEYS,
	SPEED_TYPES,
	type SpeedType,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import { monsterArmorOf } from '../actor/monsterArmorOf.js';

export interface SaveNumber {
	mod: number;
	/** Below 0 is disadvantage, above 0 is advantage. */
	rollMode: number;
}

export type ActorTransformSaves = Record<SaveKeyType, SaveNumber>;
export type ActorTransformSpeeds = Record<SpeedType, number>;

export interface ActorTransformDefenses {
	resistances: string[];
	immunities: string[];
	vulnerabilities: string[];
}

/** The numbers that a creature gives a Form. A hero gives only its speeds, so the rest is null. */
export interface CreatureStats {
	/** The maximum HP. */
	hp: number | null;
	armor: MonsterArmorType | null;
	saves: ActorTransformSaves | null;
	speeds: ActorTransformSpeeds;
	defenses: ActorTransformDefenses | null;
}

interface StoredSave {
	bonus?: number;
	defaultRollMode?: number;
}

export interface CreatureSystem {
	attributes: {
		hp?: { value?: number; max?: number; temp?: number };
		armor?: unknown;
		movement?: Partial<ActorTransformSpeeds>;
		damageResistances?: string[];
		damageImmunities?: string[];
		damageVulnerabilities?: string[];
	};
	savingThrows?: Partial<Record<SaveKeyType, StoredSave>>;
}

/** A monster's save is its stored bonus. */
function savesOf(saves: CreatureSystem['savingThrows']): ActorTransformSaves {
	return Object.fromEntries(
		SAVE_KEYS.map((key) => [
			key,
			{ mod: saves?.[key]?.bonus ?? 0, rollMode: saves?.[key]?.defaultRollMode ?? 0 },
		]),
	) as ActorTransformSaves;
}

/**
 * What a creature gives a Form, from its stored data, so a creature that is itself transformed gives
 * its own numbers. A hero has no monster armor, and gives only its speeds.
 */
export function creatureStats({ attributes, savingThrows }: CreatureSystem): CreatureStats {
	const speeds = Object.fromEntries(
		SPEED_TYPES.map((type) => [type, attributes.movement?.[type] ?? 0]),
	) as ActorTransformSpeeds;
	const armor = monsterArmorOf(attributes.armor);
	if (!armor) return { hp: null, armor: null, saves: null, speeds, defenses: null };
	return {
		hp: attributes.hp?.max ?? 0,
		armor,
		saves: savesOf(savingThrows),
		speeds,
		defenses: {
			resistances: [...(attributes.damageResistances ?? [])],
			immunities: [...(attributes.damageImmunities ?? [])],
			vulnerabilities: [...(attributes.damageVulnerabilities ?? [])],
		},
	};
}
