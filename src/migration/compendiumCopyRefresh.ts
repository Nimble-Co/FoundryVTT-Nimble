import { isCompendiumId, toInstalledId, toPackSourceId } from './compendiumSourceId.js';
import type { MigrationContext } from './MigrationBase.js';

type Json = Record<string, unknown>;

/** One pack document a Content Migration changed, as the pack was when the migration was written. */
interface CopyRefreshRow {
	/** `Compendium.nimble.<pack>.<Item|Actor>.<id>`. */
	snapshotId: string;
	name: string;
	type: string;
	classIdentifier?: string;
	/** Each changed field, by path, with the value an untouched copy holds. */
	old: Record<string, unknown>;
}

/** The pack document's data, or null when it cannot be read. */
type ReadPackDocument = (snapshotId: string) => Promise<unknown>;

interface CopyRefreshOptions {
	/** Tests pass a fake pack. A migration reads the installed one. */
	read?: ReadPackDocument;
}

/** The installed pack: a world that runs the migration late gets the pack of that release. */
async function readInstalledPack(snapshotId: string): Promise<unknown> {
	const document = (await fromUuid(toInstalledId(snapshotId) as never)) as {
		toObject?: () => unknown;
	} | null;
	return typeof document?.toObject === 'function' ? document.toObject() : null;
}

function isRecord(value: unknown): value is Json {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function sourceIdOf(source: Json): string | undefined {
	const stats = isRecord(source._stats) ? source._stats : {};
	const core = isRecord(source.flags) && isRecord(source.flags.core) ? source.flags.core : {};
	const id = stats.compendiumSource ?? core.sourceId;
	return typeof id === 'string' ? id : undefined;
}

function isEmpty(value: unknown): boolean {
	if (Array.isArray(value)) return value.length === 0;
	if (isRecord(value)) return Object.keys(value).length === 0;
	return value === '' || value === null || value === undefined;
}

/** A copy with no compendium id needs old data that is more than empty defaults, or a homebrew item could match by its name. */
function isNameMatchable(row: CopyRefreshRow): boolean {
	return Object.values(row.old).some((value) => !isEmpty(value));
}

/** The value with its object keys in order, so two values compare by content. */
function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical);
	if (isRecord(value)) {
		return Object.fromEntries(
			Object.keys(value)
				.sort()
				.map((key) => [key, canonical(value[key])]),
		);
	}
	return value;
}

/**
 * Item effects as the data model stores them. A copy holds the defaults that Foundry fills in, and
 * the old pack data does not, so both are cleaned before they are compared.
 */
function cleanEffects(value: unknown): unknown {
	if (!Array.isArray(value)) return value;
	return value.map((effect) => {
		const data = ActiveEffect.implementation.cleanData(foundry.utils.deepClone(effect)) as Json;
		delete data._stats;
		delete data.sort;
		return data;
	});
}

function sameContent(path: string, a: unknown, b: unknown): boolean {
	const comparable = (value: unknown) =>
		JSON.stringify(canonical(path === 'effects' ? cleanEffects(value) : value));
	return comparable(a) === comparable(b);
}

function nameOf(document: { name?: unknown }): string {
	return typeof document.name === 'string' ? document.name.trim().toLowerCase() : '';
}

/**
 * The one copy of the match, the compare, the pack read and the error policy that new Content
 * Migrations share. A pack document that cannot be read, is of another type, or has no value at a
 * changed path throws, so the Migration Report names the document.
 */
class CompendiumCopyRefresh {
	readonly #nameMatchable: CopyRefreshRow[];

	readonly #bySnapshotId: Map<string, CopyRefreshRow>;

	readonly #read: ReadPackDocument;

	readonly #packDocuments = new Map<string, Promise<Json>>();

	constructor(rows: CopyRefreshRow[], options: CopyRefreshOptions = {}) {
		this.#nameMatchable = rows.filter(isNameMatchable);
		this.#bySnapshotId = new Map(rows.map((row) => [row.snapshotId, row]));
		this.#read = options.read ?? readInstalledPack;
	}

	/**
	 * The compendium id and type name the document outright, with an old class feature pack id moved
	 * to the current pack. A copy with no compendium id matches by its name, type and class, unless the
	 * row's old data is only empty defaults.
	 */
	#match(source: Json): CopyRefreshRow | undefined {
		const sourceId = toPackSourceId(sourceIdOf(source));
		if (isCompendiumId(sourceId)) {
			const row = this.#bySnapshotId.get(sourceId as string);
			return row?.type === source.type ? row : undefined;
		}

		const name = nameOf(source);
		const system = isRecord(source.system) ? source.system : {};
		return this.#nameMatchable.find(
			(row) =>
				nameOf(row) === name &&
				row.type === source.type &&
				(row.classIdentifier === undefined || row.classIdentifier === system.class),
		);
	}

	/** The paths a copy holds the old value at, and the paths it holds neither value at. */
	#compare(source: Json, row: CopyRefreshRow, pack: Json): { stale: string[]; gmEdited: string[] } {
		const paths = Object.keys(row.old);
		const packValue = (path: string) => foundry.utils.getProperty(pack, path);
		const missing = paths.find((path) => packValue(path) === undefined);
		if (missing) throw new Error(`${row.snapshotId} has no ${missing}`);

		const held = (path: string) => {
			const value = foundry.utils.getProperty(source, path);
			return value === undefined && isEmpty(row.old[path]) ? row.old[path] : value;
		};
		const isNew = (path: string) => sameContent(path, held(path), packValue(path));
		const isOld = (path: string) => sameContent(path, held(path), row.old[path]);
		return {
			stale: paths.filter((path) => !isNew(path)),
			gmEdited: paths.filter((path) => !isNew(path) && !isOld(path)),
		};
	}

	/**
	 * Gives a matched copy the pack value at each path, while every path holds the old value or the
	 * pack value already. A copy that holds neither at a path stays as it is, and the context names
	 * it. A field the copy never stored counts as the old value when that is an empty default.
	 */
	async refresh(source: Json, context?: MigrationContext): Promise<void> {
		const row = this.#match(source);
		if (!row) return;
		const pack = await this.#packDocument(row);
		const { stale, gmEdited } = this.#compare(source, row, pack);
		if (gmEdited.length > 0) {
			context?.gmEdited?.(source, gmEdited);
			return;
		}
		if (stale.length === 0) return;
		for (const path of stale) {
			const value = foundry.utils.getProperty(pack, path);
			foundry.utils.setProperty(source, path, foundry.utils.deepClone(value));
		}
		console.log(`Nimble Migration | ${String(source.name)}: new pack ${stale.join(', ')}`);
	}

	/**
	 * The pack document of a copy that holds its values after the refresh, read and changed by
	 * nothing. Null for a copy that no row matches, or that the GM edited.
	 */
	async refreshedPack(source: Json): Promise<Json | null> {
		const row = this.#match(source);
		if (!row) return null;
		const pack = await this.#packDocument(row);
		return this.#compare(source, row, pack).gmEdited.length > 0 ? null : pack;
	}

	/** A pack document by its snapshot id, read once. Throws when it cannot be read or is of another type. */
	async packDocument(snapshotId: string, type: string): Promise<Json> {
		let found = this.#packDocuments.get(snapshotId);
		if (!found) {
			found = (async () => {
				const data = await this.#read(snapshotId);
				if (!isRecord(data)) throw new Error(`could not read ${snapshotId}`);
				return data;
			})();
			this.#packDocuments.set(snapshotId, found);
		}
		const data = await found;
		if (data.type !== type)
			throw new Error(`${snapshotId} is a ${String(data.type)}, not a ${type}`);
		return data;
	}

	#packDocument(row: CopyRefreshRow): Promise<Json> {
		return this.packDocument(row.snapshotId, row.type);
	}
}

export { CompendiumCopyRefresh, sourceIdOf };
export type { CopyRefreshRow };
