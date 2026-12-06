import { SYSTEM_ID } from '#system';
import { keyedQueue } from '#utils/keyedQueue.js';

/**
 * Inline Uses: item uses stored on another chat card (the host card) under
 * `flags.nimble.inlineUses.<useId>`, with no chat message of their own. Each one is a chat message
 * document in memory, with the use id as its id. Its writes go into the host card, and the
 * document hooks of chat messages run for it, so card actions and hook handlers work on it as on a
 * card.
 */

export const INLINE_USES_FLAG = 'inlineUses';
const QUERY_NAME = `${SYSTEM_ID}.inlineUseWrite`;
const HOOK_OPTIONS = { nimbleInlineUse: true } as const;

type Changes = Record<string, unknown>;

export interface InlineUseSource {
	_id: string;
	author?: string;
	[key: string]: unknown;
}

export interface InlineUseHost {
	id: string | null;
	flags?: Record<string, unknown>;
	canUserModify?(user: unknown, action: string): boolean;
	update(changes: object): Promise<unknown>;
}

interface InlineUseDocument {
	readonly id: string;
	updateSource?(changes: object, options?: object): unknown;
}

type DocumentClass = new (data: object, context?: object) => InlineUseDocument;

interface WriteQuery {
	hostId: string;
	useId: string;
	changes: Changes;
}

const queue = keyedQueue();

/** The hooks of chat message documents, called for an Inline Use. */
function callHook(hook: string, ...args: unknown[]): void {
	(Hooks.callAll as unknown as (name: string, ...rest: unknown[]) => boolean)(hook, ...args);
}
const uses = new Map<string, InlineUseDocument>();
const hostOfUse = new Map<string, string>();
const usesOfHost = new Map<string, Set<string>>();
let inlineClass: DocumentClass | null = null;
let loaded = false;

function sourcesOf(host: InlineUseHost): Record<string, InlineUseSource> {
	const stored = (host.flags?.[SYSTEM_ID] as { inlineUses?: unknown } | undefined)?.inlineUses;
	return stored && typeof stored === 'object' ? (stored as Record<string, InlineUseSource>) : {};
}

function storeChange(useId: string, changes: Changes): Changes {
	return { flags: { [SYSTEM_ID]: { [INLINE_USES_FLAG]: { [useId]: changes } } } };
}

/** The change of one use inside a change of its host card, or null when the change missed it. */
function useChange(change: unknown, useId: string): Changes | null {
	const flags = (change as { flags?: Record<string, unknown> } | null)?.flags;
	const stored = (flags?.[SYSTEM_ID] as { inlineUses?: Record<string, unknown> } | undefined)
		?.inlineUses;
	const own = stored?.[useId];
	return own && typeof own === 'object' ? (own as Changes) : null;
}

function documentClass(): DocumentClass {
	if (inlineClass) return inlineClass;
	const Base = (CONFIG as unknown as { ChatMessage: { documentClass: DocumentClass } }).ChatMessage
		.documentClass;
	inlineClass = class InlineUse extends Base {
		async update(changes: Changes = {}): Promise<this | undefined> {
			const host = hostOfInlineUse(this);
			if (!host) return undefined;
			return (await writeInlineUse(host, this.id, withRollData(changes))) ? this : undefined;
		}

		async delete(): Promise<this | undefined> {
			const host = hostOfInlineUse(this);
			if (!host?.id) return undefined;
			const deletion = new foundry.data.operators.ForcedDeletion();
			await writeStore(host, { [`flags.${SYSTEM_ID}.${INLINE_USES_FLAG}.${this.id}`]: deletion });
			return this;
		}
	} as unknown as DocumentClass;
	return inlineClass;
}

/** The store is flags, so rolls go in as the data a chat message keeps of them. */
function withRollData(changes: Changes): Changes {
	if (!Array.isArray(changes.rolls)) return changes;
	const rolls = changes.rolls.map((roll) =>
		typeof roll === 'string' ? roll : JSON.stringify(roll),
	);
	return { ...changes, rolls };
}

function refresh(doc: InlineUseDocument, source: InlineUseSource): void {
	const data = foundry.utils.deepClone(source);
	if (typeof doc.updateSource === 'function') doc.updateSource(data, { recursive: false });
	else Object.assign(doc, data);
}

function drop(useId: string): InlineUseDocument | undefined {
	const doc = uses.get(useId);
	uses.delete(useId);
	const hostId = hostOfUse.get(useId);
	hostOfUse.delete(useId);
	if (hostId) usesOfHost.get(hostId)?.delete(useId);
	return doc;
}

interface SyncOptions {
	/** The change of the host card, as its update hook gives it. */
	change?: unknown;
	userId?: string;
	/** Register only: the uses were made before, so no hook runs (a reload). */
	quiet?: boolean;
	/** The host card is gone. */
	deleted?: boolean;
}

/**
 * Follows the stored uses of a host card: a new use is made and its create hook runs, a changed
 * use takes its new data and its update hook runs, a use that went runs its delete hook.
 */
export function syncInlineUses(host: InlineUseHost, options: SyncOptions = {}): void {
	if (!host.id) return;
	const hostId = host.id;
	const sources = options.deleted ? {} : sourcesOf(host);
	const userId = options.userId ?? game.user?.id;
	const known = usesOfHost.get(hostId) ?? new Set<string>();
	for (const useId of [...known]) {
		if (useId in sources) continue;
		const doc = drop(useId);
		if (doc && !options.quiet) callHook('deleteChatMessage', doc, { ...HOOK_OPTIONS }, userId);
	}
	const ids = new Set<string>();
	usesOfHost.set(hostId, ids);
	for (const [useId, source] of Object.entries(sources)) {
		if (!source || typeof source !== 'object') continue;
		ids.add(useId);
		const existing = uses.get(useId);
		if (!existing) {
			const Cls = documentClass();
			const doc = new Cls(foundry.utils.deepClone({ ...source, _id: useId }));
			uses.set(useId, doc);
			hostOfUse.set(useId, hostId);
			if (!options.quiet) {
				callHook('createChatMessage', doc, { ...HOOK_OPTIONS }, source.author ?? userId);
			}
			continue;
		}
		const change = options.change === undefined ? null : useChange(options.change, useId);
		if (options.change !== undefined && !change) continue;
		refresh(existing, { ...source, _id: useId });
		if (change && !options.quiet) {
			callHook('updateChatMessage', existing, change, { ...HOOK_OPTIONS, diff: true }, userId);
		}
	}
}

/** The chat log renders before the ready hook, so the first read finds the stored uses. */
function loadStored(): void {
	if (loaded || !game.messages) return;
	loaded = true;
	for (const message of game.messages.contents ?? []) {
		syncInlineUses(message as unknown as InlineUseHost, { quiet: true });
	}
}

/** A chat message by its id, or the Inline Use with that id. Undefined for an unknown id. */
export function cardOf<T = ChatMessage.Implementation>(
	id: string | null | undefined,
): T | undefined {
	if (!id) return undefined;
	const message = game.messages?.get(id);
	if (message) return message as unknown as T;
	loadStored();
	return uses.get(id) as unknown as T | undefined;
}

const timeOf = (card: unknown) => Number((card as { timestamp?: unknown }).timestamp) || 0;

/** Every chat message and every Inline Use, in the order they were made. */
export function everyCard<T = ChatMessage.Implementation>(): T[] {
	loadStored();
	const cards: unknown[] = [...(game.messages?.contents ?? []), ...uses.values()];
	return cards.sort((a, b) => timeOf(a) - timeOf(b)) as T[];
}

export function isInlineUse(card: unknown): boolean {
	const id = (card as { id?: string } | null)?.id;
	return !!id && uses.get(id) === card;
}

export function hostOfInlineUse(card: unknown): InlineUseHost | null {
	const id = (card as { id?: string } | null)?.id;
	const hostId = id ? hostOfUse.get(id) : undefined;
	return hostId ? ((game.messages?.get(hostId) as unknown as InlineUseHost) ?? null) : null;
}

/**
 * The card that holds a card id: the chat message with that id, or the host card of the Inline Use
 * with that id. Undefined for an unknown id.
 */
export function rootCardOf<T = ChatMessage.Implementation>(
	id: string | null | undefined,
): T | undefined {
	const card = cardOf(id);
	if (!card || !isInlineUse(card)) return card as T | undefined;
	return (hostOfInlineUse(card) ?? undefined) as T | undefined;
}

/** The Inline Uses of a host card, in the order they are stored. */
export function inlineUsesOf<T = unknown>(host: InlineUseHost | null | undefined): T[] {
	if (!host?.id) return [];
	loadStored();
	return Object.keys(sourcesOf(host))
		.map((useId) => uses.get(useId))
		.filter((doc): doc is InlineUseDocument => !!doc) as unknown as T[];
}

async function writeStore(host: InlineUseHost, changes: Changes): Promise<boolean> {
	if (!host.id) return false;
	await queue.run(`inline:${host.id}`, () => host.update(changes));
	return true;
}

/**
 * Writes a change of an Inline Use into its host card. A user who cannot edit the host card asks
 * the active GM. Resolves false when nobody can write it.
 */
export async function writeInlineUse(
	host: InlineUseHost,
	useId: string,
	changes: Changes,
): Promise<boolean> {
	if (!host.id) return false;
	if (host.canUserModify?.(game.user, 'update')) {
		return writeStore(host, storeChange(useId, changes));
	}
	const gm = (game.users as unknown as { activeGM?: { query(n: string, d: object): unknown } })
		?.activeGM;
	if (!gm) return false;
	const query: WriteQuery = { hostId: host.id, useId, changes };
	return (await gm.query(QUERY_NAME, query)) === true;
}

/** Stores a new Inline Use on a host card. */
export function addInlineUse(host: InlineUseHost, source: InlineUseSource): Promise<boolean> {
	return writeInlineUse(host, source._id, source);
}

function registerQuery(): void {
	const queries = (CONFIG as unknown as { queries?: Record<string, unknown> }).queries;
	if (!queries) return;
	queries[QUERY_NAME] = async (data: WriteQuery) => {
		const host = game.messages?.get(data.hostId) as unknown as InlineUseHost | undefined;
		if (!host) return false;
		return writeStore(host, storeChange(data.useId, data.changes));
	};
}

export function registerInlineUses(): void {
	registerQuery();
	if (!(CONFIG as unknown as { queries?: unknown }).queries) Hooks.once('init', registerQuery);
	Hooks.once('ready', loadStored);
	Hooks.on('createChatMessage', (message: unknown, _options: unknown, userId: string) => {
		if (isInlineUse(message)) return;
		syncInlineUses(message as InlineUseHost, { userId });
	});
	Hooks.on(
		'updateChatMessage',
		(message: unknown, change: unknown, _options: unknown, userId: string) => {
			if (isInlineUse(message)) return;
			const flags = (change as { flags?: Record<string, unknown> } | null)?.flags;
			const touched = (flags?.[SYSTEM_ID] as Record<string, unknown> | undefined)?.[
				INLINE_USES_FLAG
			];
			if (touched === undefined) return;
			syncInlineUses(message as InlineUseHost, { change, userId });
		},
	);
	Hooks.on('deleteChatMessage', (message: unknown, _options: unknown, userId: string) => {
		if (isInlineUse(message)) return;
		syncInlineUses(message as InlineUseHost, { deleted: true, userId });
	});
}

/** Forget every Inline Use (tests). */
export function forgetInlineUses(): void {
	uses.clear();
	hostOfUse.clear();
	usesOfHost.clear();
	inlineClass = null;
	loaded = false;
}
