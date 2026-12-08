import type {
	ActorTransformLook,
	ActorTransformNumberChoices,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import type { CreatureStats } from './creatureStats.js';
import type { TokenSize } from './tokenSize.js';

interface ActorTransformChange {
	key: string;
	type: 'override' | 'add';
	value: unknown;
	phase: 'initial';
}

type TokenData = Record<string, unknown>;

/** The stored data of a creature that its Form copies. */
export interface CreatureCopy {
	name: string;
	img: string | null;
	size: string;
	token: TokenSize & TokenData;
	stats: CreatureStats;
}

interface SightData {
	enabled?: boolean;
	range?: number | null;
	visionMode?: string;
}

const isData = (value: unknown): value is TokenData =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The `initial` phase is before core picks the ring's subject from the art. Core reads `@` in a text
 * as a reference, and trims a text when it stores it. It does neither to a text in a list.
 */
function change(
	key: string,
	type: ActorTransformChange['type'],
	value: unknown,
): ActorTransformChange {
	const literal =
		typeof value === 'string' && (value.includes('@') || value !== value.trim()) ? [value] : value;
	return { key, type, value: literal, phase: 'initial' };
}

/** One change for each value, because core applies no change to a whole group of fields. */
function overrides(key: string, value: unknown): ActorTransformChange[] {
	if (!isData(value)) return [change(key, 'override', value)];
	return Object.entries(value).flatMap(([part, inner]) => overrides(`${key}.${part}`, inner));
}

function nameChanges(name: string, choice: ActorTransformLook['name']): ActorTransformChange[] {
	if (choice === 'form') {
		return [change('name', 'override', name), change('token.name', 'override', name)];
	}
	if (choice === 'both') {
		return [change('name', 'add', ` (${name})`), change('token.name', 'add', ` (${name})`)];
	}
	return [];
}

/**
 * Core sets the values of a vision mode when a change sets the mode, so the mode goes first. It adds
 * the basic detection modes before any change, so they are here. A creature with its vision off has
 * none to give: it must not make the actor's player blind.
 */
function visionChanges({ sight, detectionModes }: TokenData): ActorTransformChange[] {
	const { enabled, visionMode, ...values } = (sight ?? {}) as SightData;
	if (!enabled) return [];
	return [
		change('token.sight.visionMode', 'override', visionMode),
		...overrides('token.sight', { enabled, ...values }),
		change('token.detectionModes', 'override', {
			lightPerception: { enabled: true, range: null },
			basicSight: { enabled: true, range: values.range },
			...(detectionModes as object),
		}),
	];
}

/**
 * The numbers that the stored data holds. The size must be in the first phase for the `self:size` tag.
 * Only an actor that stores its armor as a text gets the creature's armor here: hero armor is another
 * kind of data, so the Form's last step gives a hero its monster armor.
 */
function numberChanges(
	{ size, stats }: CreatureCopy,
	numbers: ActorTransformNumberChoices,
	hasMonsterArmor: boolean,
): ActorTransformChange[] {
	const { armor, defenses } = stats;
	return [
		...(numbers.size === 'form'
			? [change('system.attributes.sizeCategory', 'override', size)]
			: []),
		...(numbers.armor === 'form' && armor && hasMonsterArmor
			? [change('system.attributes.armor', 'override', armor)]
			: []),
		...(numbers.defenses === 'form' && defenses
			? [
					change('system.attributes.damageResistances', 'override', defenses.resistances),
					change('system.attributes.damageImmunities', 'override', defenses.immunities),
					change('system.attributes.damageVulnerabilities', 'override', defenses.vulnerabilities),
				]
			: []),
	];
}

/** The effect changes that give an actor and its tokens the numbers, size and look of the creature. */
export function actorTransformChanges(
	copy: CreatureCopy,
	look: ActorTransformLook,
	numbers: ActorTransformNumberChoices,
	{ hasMonsterArmor }: { hasMonsterArmor: boolean },
): ActorTransformChange[] {
	const { name, img, token } = copy;
	return [
		...numberChanges(copy, numbers, hasMonsterArmor),
		...nameChanges(name, look.name),
		...(look.art === 'form'
			? [
					...overrides('img', img),
					...overrides('token.texture', token.texture),
					...overrides('token.ring', token.ring),
				]
			: []),
		...(look.vision === 'form' ? visionChanges(token) : []),
		...(look.light === 'form' ? overrides('token.light', token.light) : []),
	];
}
