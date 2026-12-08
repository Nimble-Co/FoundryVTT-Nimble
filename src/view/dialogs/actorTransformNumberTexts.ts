import type {
	ActorTransformDefenses,
	ActorTransformSaves,
	ActorTransformSpeeds,
} from '#utils/actorTransformation/creatureStats.js';
import type {
	ActorNumbers,
	ArmorNumber,
} from '#utils/actorTransformation/resolveActorTransformNumbers.js';
import localize from '#utils/localize.js';
import { signedNumber } from '#utils/signedNumber.js';
import {
	type ActorTransformNumberRow,
	SAVE_KEYS,
	SPEED_TYPES,
} from '../../models/activeEffect/nimbleEffectChoices.js';

const TEXT = 'NIMBLE.transformation.numbers';

function armorText(armor: ArmorNumber): string {
	return armor.kind === 'hero' ? String(armor.value) : localize(`NIMBLE.armorTypes.${armor.type}`);
}

/** "STR +0, DEX +2 with advantage" */
function savesText(saves: ActorTransformSaves): string {
	return SAVE_KEYS.map((key) => {
		const { mod, rollMode } = saves[key];
		const text = rollMode > 0 ? 'saveAdvantage' : rollMode < 0 ? 'saveDisadvantage' : 'save';
		return localize(`${TEXT}.${text}`, {
			save: localize(`${TEXT}.saveNames.${key}`),
			mod: signedNumber(mod),
		});
	}).join(', ');
}

/** "Walk 7, Fly 10": the walk Speed, and each other Speed that there is. */
function speedsText(speeds: ActorTransformSpeeds): string {
	return SPEED_TYPES.filter((type) => type === 'walk' || speeds[type] > 0)
		.map((type) =>
			localize(`${TEXT}.speed`, {
				speed: localize(`${TEXT}.speedNames.${type}`),
				value: String(speeds[type]),
			}),
		)
		.join(', ');
}

/** "Immune Poison; Vulnerable Cold", or "None". */
function defensesText({
	resistances,
	immunities,
	vulnerabilities,
}: ActorTransformDefenses): string {
	const groups = [
		['resist', resistances],
		['immune', immunities],
		['vulnerable', vulnerabilities],
	] as const;
	const parts = groups
		.filter(([, types]) => types.length > 0)
		.map(([group, types]) =>
			localize(`${TEXT}.${group}`, {
				types: types.map((type) => localize(`NIMBLE.damageTypes.${type}`)).join(', '),
			}),
		);
	return parts.length > 0 ? parts.join('; ') : localize(`${TEXT}.none`);
}

/** The text of each number that an actor in a Form has, for the result column. No HP is empty. */
export function actorTransformNumberTexts(
	{ armor, saves, speeds, defenses }: ActorNumbers,
	size: string,
	hp: { value: number; max: number } | null,
): Record<ActorTransformNumberRow, string> {
	return {
		hp: hp ? localize(`${TEXT}.hpResult`, { value: String(hp.value), max: String(hp.max) }) : '',
		armor: armorText(armor),
		saves: savesText(saves),
		speeds: speedsText(speeds),
		size: localize(`NIMBLE.sizeCategories.${size}`),
		defenses: defensesText(defenses),
	};
}
