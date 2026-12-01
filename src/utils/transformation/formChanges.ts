import type { FormLook } from '../../models/activeEffect/nimbleEffectChoices.js';
import type { TokenSize } from './tokenSize.js';

interface FormChange {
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
function change(key: string, type: FormChange['type'], value: unknown): FormChange {
	const literal =
		typeof value === 'string' && (value.includes('@') || value !== value.trim()) ? [value] : value;
	return { key, type, value: literal, phase: 'initial' };
}

/** One change for each value, because core applies no change to a whole group of fields. */
function overrides(key: string, value: unknown): FormChange[] {
	if (!isData(value)) return [change(key, 'override', value)];
	return Object.entries(value).flatMap(([part, inner]) => overrides(`${key}.${part}`, inner));
}

function nameChanges(name: string, choice: FormLook['name']): FormChange[] {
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
function visionChanges({ sight, detectionModes }: TokenData): FormChange[] {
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

/** The effect changes that give an actor and its tokens the size and the look of the creature. */
export function formChanges(
	{ name, img, size, token }: CreatureCopy,
	look: FormLook,
): FormChange[] {
	return [
		change('system.attributes.sizeCategory', 'override', size),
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
