import {
	type ActorTransformNumberChoices,
	KEEP_GROUPS,
	type KeepGroup,
} from '../../src/models/activeEffect/nimbleEffectChoices.js';
import { applyActorTransformMaxHp } from '../../src/utils/actorTransformation/applyActorTransformMaxHp.js';
import { applyActorTransformNumbers } from '../../src/utils/actorTransformation/applyActorTransformNumbers.js';
import type { TokenSize } from '../../src/utils/actorTransformation/tokenSize.js';
import { prepareUnusable } from '../../src/utils/actorTransformation/unusableReason.js';
import type { StandInToken } from './standInScene.js';

/** A look as a test reads it: the plain data of an actor or of a token. */
export type LookData = Record<string, unknown>;

interface StandInChange {
	key: string;
	type: string;
	value: unknown;
}

export interface StandInEffect {
	id: string;
	active: boolean;
	disabled?: boolean;
	duration?: { expired?: boolean };
	system: { changes: StandInChange[]; form: unknown } & Record<string, unknown>;
	[key: string]: unknown;
}

export interface StandInItem {
	id: string;
	name: string;
	type: string;
	[key: string]: unknown;
}

type EmbeddedType = 'ActiveEffect' | 'Item';

interface StandInOptions {
	name?: string;
	img?: string;
	type?: string;
	uuid?: string;
	size?: string;
	token?: LookData;
	/** More of the prepared data of the actor, such as its armor, saves and speeds. */
	system?: LookData;
	flags?: LookData;
	/** The stored data of its items, such as the abilities of a monster. */
	items?: (LookData & { type: string })[];
}

const TOKEN_LOOK: TokenSize & LookData = {
	name: 'Tessa',
	disposition: 1,
	displayName: 20,
	displayBars: 40,
	width: 1,
	height: 1,
	depth: 1,
	texture: {
		src: 'tokens/tessa.webp',
		anchorX: 0.5,
		anchorY: 0.5,
		fit: 'contain',
		scaleX: 1,
		scaleY: 1,
		tint: '#ffffff',
		alphaThreshold: 0.75,
	},
	ring: {
		enabled: true,
		colors: { ring: '#ff0000', background: '#00ff00' },
		effects: 1,
		subject: { scale: 1, texture: 'tokens/tessa-subject.webp' },
	},
	sight: {
		enabled: true,
		range: 0,
		angle: 360,
		visionMode: 'basic',
		color: null,
		attenuation: 0.1,
		brightness: 0,
		saturation: 0,
		contrast: 0,
	},
	detectionModes: {},
	light: {
		negative: false,
		priority: 0,
		alpha: 0.5,
		angle: 360,
		bright: 2,
		color: '#ffaa00',
		coloration: 1,
		dim: 4,
		attenuation: 0.5,
		luminosity: 0.5,
		saturation: 0,
		contrast: 0,
		shadows: 0,
		animation: { type: 'torch', speed: 5, intensity: 5, reverse: false },
		darkness: { min: 0, max: 1 },
	},
};

/** Plain data over plain data, in depth. The shared mock of `mergeObject` copies only the top level. */
function over<Data extends LookData>(base: Data, changes: LookData): Data {
	const merged: LookData = structuredClone(base);
	for (const [key, value] of Object.entries(changes)) {
		const current = merged[key];
		merged[key] =
			isData(current) && isData(value) ? over(current, value) : structuredClone(value as never);
	}
	return merged as Data;
}

function isData(value: unknown): value is LookData {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** As core: a key with dots is a path, and a `ForcedDeletion` removes the value at its path. */
function write(data: LookData, changes: LookData): void {
	for (const [key, value] of Object.entries(changes)) {
		const path = key.split('.');
		const last = path.pop() as string;
		let target = data;
		for (const part of path) {
			if (!isData(target[part])) target[part] = {};
			target = target[part] as LookData;
		}
		if (value instanceof foundry.data.operators.ForcedDeletion) delete target[last];
		else if (isData(value) && isData(target[last])) write(target[last] as LookData, value);
		else target[last] = structuredClone(value);
	}
}

/** The database keeps a text change with no space at its ends. */
function stored(value: unknown): unknown {
	return typeof value === 'string' ? value.trim() : structuredClone(value);
}

/** Core reads `@` in a text value as a reference, and does not apply a change with an unknown one. */
function applyTo(look: LookData, { key, type, value }: StandInChange): void {
	if (typeof value === 'string' && value.includes('@')) return;
	const path = key.split('.');
	const last = path.pop() as string;
	const target = path.reduce((data, part) => data[part] as LookData, look);
	const given = Array.isArray(value) && !Array.isArray(target[last]) ? String(value) : value;
	if (type === 'override') target[last] = given;
	else if (type === 'add') target[last] = `${String(target[last])}${String(given)}`;
	else throw new Error(`The stand-in has no change type ${type}`);
}

/** A creature that can transform, or that another one can turn into. */
export function standInCreature(options: StandInOptions = {}) {
	const name = options.name ?? 'Tessa';
	const source = {
		name,
		img: options.img ?? 'portraits/tessa.webp',
		system: over(
			{ attributes: { sizeCategory: options.size ?? 'medium' } },
			options.system ?? {},
		) as {
			attributes: LookData & { sizeCategory: string };
		} & LookData,
		flags: structuredClone(options.flags ?? {}) as LookData,
		items: structuredClone(options.items ?? []),
	};
	const tokens: StandInToken[] = [];
	const token = over(TOKEN_LOOK, { name, ...options.token });
	const effects: StandInEffect[] = [];
	const items: StandInItem[] = [];
	let made = 0;
	/** As core: each change prepares the actor again. */
	const prepare = () => prepareUnusable(creature as never);

	const creature = {
		id: name,
		uuid: options.uuid ?? `Actor.${name}`,
		type: options.type ?? 'character',
		effects,
		items,
		source,
		token,
		tokens,
		prototypeToken: { toObject: () => structuredClone(token) },
		getDependentTokens: () => [...tokens],
		get name() {
			return this.look().name as string;
		},
		get img() {
			return this.look().img as string;
		},
		toObject: () => structuredClone(source),
		get flags() {
			return source.flags;
		},
		getRollData: () => ({ level: (source.system.details as LookData | undefined)?.level ?? 1 }),
		/** As core: the changes are paths in the stored data. */
		update: async (changes: LookData) => {
			write(source as unknown as LookData, changes);
		},
		/** Core gives a token the usual shape of the scene that the user views. */
		getTokenDocument: async () => ({ toObject: () => ({ ...structuredClone(token), shape: 4 }) }),
		/** As core: gives the new documents. */
		createEmbeddedDocuments: async (
			type: EmbeddedType,
			data: object[],
			options: { keepId?: boolean } = {},
		) => {
			if (type === 'Item') {
				// Core needs a type; a test that does not care gets an object.
				const added = (structuredClone(data) as StandInItem[]).map(({ _id, ...entry }, index) => ({
					...entry,
					type: entry.type ?? 'object',
					id: options.keepId && typeof _id === 'string' ? _id : `item${items.length + index + 1}`,
				}));
				items.push(...added);
				prepare();
				return added;
			}
			const created = structuredClone(data) as StandInEffect[];
			for (const entry of created) {
				entry.id = `effect${++made}`;
				entry.active = !entry.disabled && !entry.duration?.expired;
				for (const change of entry.system.changes) change.value = stored(change.value);
				effects.push(entry);
			}
			prepare();
			return created;
		},
		/** The Off switch, or core's expiry. An item takes changes at their paths. */
		updateEmbeddedDocuments: async (
			type: EmbeddedType,
			updates: ({ _id: string } & Partial<StandInEffect>)[],
		) => {
			if (type === 'Item') {
				for (const { _id, ...changes } of updates) {
					const item = items.find((each) => each.id === _id);
					if (item) write(item, changes);
				}
				prepare();
				return;
			}
			for (const { _id, ...changes } of structuredClone(updates)) {
				const effect = effects.find((each) => each.id === _id);
				if (!effect) continue;
				Object.assign(effect, changes);
				effect.active = !effect.disabled && !effect.duration?.expired;
			}
			prepare();
		},
		deleteEmbeddedDocuments: async (type: EmbeddedType, ids: string[]) => {
			const documents: { id: string }[] = type === 'Item' ? items : effects;
			for (const id of ids) {
				const index = documents.findIndex((document) => document.id === id);
				if (index >= 0) documents.splice(index, 1);
			}
			prepare();
		},
		/** What the sheet shows for this actor. */
		look(): LookData {
			const { name, img } = this.shown();
			return { name, img };
		},
		/** The size that rules and the sheet read. */
		size() {
			return this.shown().system.attributes.sizeCategory;
		},
		shown(): typeof source {
			const shown = structuredClone(source);
			for (const change of changesOf(effects)) {
				if (!change.key.startsWith('token.')) applyTo(shown, change);
			}
			return shown;
		},
		/** The numbers that the sheet shows: the actor's own, the Form's changes, then its last step. */
		numbers(): LookData {
			const prepared = { type: this.type, system: this.shown().system as never, effects };
			applyActorTransformMaxHp(prepared);
			applyActorTransformNumbers(prepared);
			return prepared.system;
		},
		/** What the canvas shows for a token of this actor. */
		tokenLook(own: LookData = {}): LookData {
			const look = over(token, own);
			for (const change of changesOf(effects)) {
				if (change.key.startsWith('token.')) applyTo(look, { ...change, key: change.key.slice(6) });
			}
			return look;
		},
	};
	return creature;
}

function changesOf(effects: StandInEffect[]): StandInChange[] {
	return effects.filter((effect) => effect.active).flatMap((effect) => effect.system.changes);
}

export type StandInCreature = ReturnType<typeof standInCreature>;

/** An owl with its own art, ring, vision and light. */
export function standInOwl(options: StandInOptions = {}) {
	return standInCreature({
		name: 'Owl',
		img: 'portraits/owl.webp',
		type: 'npc',
		...options,
		token: {
			disposition: -1,
			displayName: 0,
			displayBars: 0,
			texture: { src: 'tokens/owl.webp', scaleX: 0.5, scaleY: 0.5, tint: '#cccccc' },
			ring: {
				enabled: false,
				colors: { ring: null, background: null },
				effects: 4,
				subject: { scale: 1.5, texture: null },
			},
			...options.token,
		},
	});
}

/** The effect of a Form that is on and gives the creature's monster armor, as an actor holds it. */
export function monsterArmorActorTransform(
	armor: 'none' | 'medium' | 'heavy',
	{ kept = false } = {},
) {
	return {
		id: 'formEffect',
		active: true,
		system: {
			changes: [],
			form: {
				creature: { uuid: 'Actor.Worg', name: 'Worg' },
				look: {},
				tokenSize: { width: 1, height: 1, depth: 1 },
				numbers: { armor: kept ? 'keep' : 'form' },
				stats: {
					armor,
					saves: null,
					speeds: { walk: 6, fly: 0, swim: 0, climb: 0, burrow: 0 },
					defenses: null,
				},
			},
		},
	};
}

/** Keep boxes with no group ticked. */
export const NOTHING_KEPT = Object.fromEntries(
	KEEP_GROUPS.map((group) => [group, false]),
) as Record<KeepGroup, boolean>;

/**
 * The effect of a Wolf Form that is on, as an actor holds it. It keeps the groups and numbers that are given;
 * the other groups are kept, and the other numbers are as Look only.
 */
export function wolfForm(
	groups: Partial<Record<KeepGroup, boolean>> = {},
	numbers: Partial<ActorTransformNumberChoices> = {},
) {
	return {
		id: 'wolf',
		active: true,
		system: {
			changes: [],
			form: {
				creature: { uuid: 'Actor.Wolf', name: 'Wolf' },
				numbers,
				keep: { groups: { ...groups }, items: {} as Record<string, boolean> },
			},
		},
	};
}

/** Gives a stand-in actor of a unit test these effects, such as a Form. With none, it is in no Form. */
export function setEffects(actor: object, ...effects: object[]): void {
	(actor as { effects: object[] }).effects = effects;
}

/** The effect of a Form that the item with this identifier gave, for a stand-in actor. */
export function actorTransformFromItem(identifier: string, name = identifier) {
	return {
		id: 'form',
		active: true,
		flags: {},
		system: { form: { creature: { uuid: '', name }, identifier } },
	};
}
