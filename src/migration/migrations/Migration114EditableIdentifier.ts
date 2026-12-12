import { SYSTEM_ID } from '#system';
import localize from '../../utils/localize.js';
import { MigrationBase, type MigrationContext, type MigrationKind } from '../MigrationBase.js';

type Sluggable = string & { slugify(options: { strict: boolean }): string };
type Json = Record<string, any>;

function oldIdentifier(name: string): string {
	return (name as Sluggable).slugify({ strict: true });
}

// Frozen copy of `identifierFromName` as this migration shipped it.
function newIdentifier(name: string): string {
	const spelled = name
		.replace(/['’]/g, '')
		.replace(/\+/g, ' plus ')
		.replace(/&/g, ' and ')
		.replace(/[^\p{L}\p{N}\s]/gu, ' ') as Sluggable;
	return spelled
		.slugify({ strict: false })
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '');
}

interface NamedItem {
	type: string;
	name: string;
	stored: string;
}

/** The Identifier an item had before this migration: only an ancestry kept a typed one. */
function identifierBefore(item: NamedItem): string {
	const stored = item.stored.trim();
	return item.type === 'ancestry' && stored ? stored : oldIdentifier(item.name);
}

/**
 * The value the field keeps. An ancestry keeps what its author typed. Any other item follows its
 * name, except a stored value that both rules give: that value is the item's Identifier either way.
 */
function storedAfter(item: NamedItem): string {
	const stored = item.stored.trim();
	if (item.type === 'ancestry') return stored;
	const before = oldIdentifier(item.name);
	return stored && stored === before && before === newIdentifier(item.name) ? stored : '';
}

function identifierAfter(item: NamedItem): string {
	return storedAfter(item) || newIdentifier(item.name);
}

interface Renames {
	identifiers: Map<string, string>;
	/** Old Identifiers that more than one item had, and that do not all become the same new one. */
	ambiguous: Set<string>;
	/** Subclass feature group keys: the subclass name, in the old and the new form. */
	groups: Map<string, string>;
}

function renamesOf(items: NamedItem[]): Renames {
	const after = new Map<string, Set<string>>();
	const groupAfter = new Map<string, Set<string>>();
	const add = (map: Map<string, Set<string>>, from: string, to: string) => {
		if (!from) return;
		map.set(from, (map.get(from) ?? new Set()).add(to));
	};
	for (const item of items) {
		add(after, identifierBefore(item), identifierAfter(item));
		if (item.type === 'subclass')
			add(groupAfter, oldIdentifier(item.name), newIdentifier(item.name));
	}
	const identifiers = new Map<string, string>();
	const ambiguous = new Set<string>();
	for (const [from, targets] of after) {
		const [only] = targets;
		if (targets.size === 1 && only !== from) identifiers.set(from, only);
		else if (targets.size > 1) ambiguous.add(from);
	}
	const groups = new Map<string, string>();
	for (const [from, targets] of groupAfter) {
		const [only] = targets;
		if (targets.size === 1 && only !== from) groups.set(from, only);
	}
	return { identifiers, ambiguous, groups };
}

/** Tag prefixes whose value is an item Identifier. The longest prefix goes first. */
const ITEM_TAG_PREFIXES = [
	'self:form',
	'identifier',
	'class',
	'subclass',
	'feature',
	'ancestry',
	'background',
];

/** Keys that hold one item Identifier. */
const IDENTIFIER_KEYS = new Set([
	'itemIdentifier',
	'attackOrigin',
	'exceptItemIdentifier',
	'grantIdentifier',
	'offerSource',
	'damageOfItem',
	'fromItemIdentifier',
	'class',
	'parentClass',
	'startingClass',
	'classIdentifier',
]);

/** Keys that hold a list of item Identifiers, or of objects with an `identifier`. */
const IDENTIFIER_LIST_KEYS = new Set([
	'classes',
	'forms',
	'spells',
	'levels',
	'origin',
	'items',
	'always',
	'never',
]);

/** Parents whose own `identifier` key names an item. Elsewhere `identifier` is a rule or pool key. */
const IDENTIFIER_PARENTS = new Set(['items', 'always', 'never', 'form', 'origin']);

const PREDICATE_KEYS = new Set(['predicate', 'otherCreature', 'cardHintWhen', 'targetCondition']);

const GROUP_KEYS = new Set(['group', 'featureGroup']);

class ReferenceRewrite {
	readonly kept = new Set<string>();

	changed = false;

	constructor(readonly renames: Renames) {}

	identifier(value: string): string {
		const next = this.renames.identifiers.get(value);
		if (next !== undefined) {
			this.changed = true;
			return next;
		}
		if (this.renames.ambiguous.has(value)) this.kept.add(value);
		return value;
	}

	group(value: string): string {
		const next = this.renames.groups.get(value);
		if (next === undefined) return value;
		this.changed = true;
		return next;
	}

	atom(atom: string): string {
		for (const prefix of ITEM_TAG_PREFIXES) {
			if (atom.startsWith(`${prefix}:`)) {
				return `${prefix}:${this.identifier(atom.slice(prefix.length + 1))}`;
			}
		}
		return atom;
	}

	/** A predicate value under a key: `{class: 'x'}`, `{class: ['x']}`, `{class: {equal: 'x'}}`. */
	#keyed(key: string, value: unknown): unknown {
		if (typeof value === 'string') return this.atom(`${key}:${value}`).slice(key.length + 1);
		if (Array.isArray(value)) return value.map((each) => this.#keyed(key, each));
		if (value && typeof value === 'object') {
			return Object.fromEntries(
				Object.entries(value).map(([op, each]) => [op, this.#keyed(key, each)]),
			);
		}
		return value;
	}

	predicate(value: unknown): unknown {
		if (typeof value === 'string') return this.atom(value);
		if (Array.isArray(value)) return value.map((each) => this.predicate(each));
		if (!value || typeof value !== 'object') return value;
		return Object.fromEntries(
			Object.entries(value).map(([key, each]) => [
				key,
				key.startsWith('$') ? this.predicate(each) : this.#keyed(key, each),
			]),
		);
	}

	#listEntry(key: string, entry: unknown): unknown {
		if (typeof entry === 'string') return this.identifier(entry);
		if (entry && typeof entry === 'object') this.walk(entry as Json, key);
		return entry;
	}

	walk(node: Json, parentKey = ''): void {
		for (const [key, value] of Object.entries(node)) {
			if (typeof value === 'string') {
				if (
					IDENTIFIER_KEYS.has(key) ||
					(key === 'identifier' && IDENTIFIER_PARENTS.has(parentKey)) ||
					(key === 'source' && parentKey === 'doubleFor')
				) {
					node[key] = this.identifier(value);
				} else if (GROUP_KEYS.has(key)) {
					node[key] = this.group(value);
				}
			} else if (PREDICATE_KEYS.has(key) && value && typeof value === 'object') {
				node[key] = this.predicate(value);
			} else if (key === 'chargeRecoveryDomain' && Array.isArray(value)) {
				node[key] = value.map((atom) => (typeof atom === 'string' ? this.atom(atom) : atom));
			} else if (Array.isArray(value)) {
				node[key] = IDENTIFIER_LIST_KEYS.has(key)
					? value.map((entry) => this.#listEntry(key, entry))
					: value.map((entry) => {
							if (entry && typeof entry === 'object') this.walk(entry as Json, key);
							return entry;
						});
			} else if (value && typeof value === 'object') {
				this.walk(value as Json, key);
			}
		}
	}
}

function namedItem(source: Json): NamedItem | null {
	if (typeof source?.name !== 'string' || !source.type) return null;
	const stored = source.system?.identifier;
	return { type: source.type, name: source.name, stored: typeof stored === 'string' ? stored : '' };
}

/** Every item the world can link to: its own, on its actors, and in every item compendium. */
async function worldItems(): Promise<NamedItem[]> {
	const items: NamedItem[] = [];
	const push = (source: Json) => {
		const item = namedItem(source);
		if (item) items.push(item);
	};
	for (const item of game.items ?? []) push(item.toObject());
	for (const actor of game.actors ?? []) for (const item of actor.items) push(item.toObject());
	for (const pack of game.packs ?? []) {
		if (pack.documentName === 'Item') {
			const index = await pack.getIndex({ fields: ['system.identifier'] as never });
			for (const entry of index) push(entry as Json);
		} else if (pack.documentName === 'Actor' && pack.metadata.packageType === 'world') {
			for (const actor of await pack.getDocuments()) {
				for (const item of (actor as Actor).items) push(item.toObject());
			}
		}
	}
	return items;
}

const LANGUAGE_SETTING = 'languageCustomizations';

/**
 * Identifier fields now keep a typed value, and a blank one uses a new name rule: every symbol
 * separates words. Clear the values the system ignored, move each item to its new Identifier, and
 * rewrite the links to it in world data. A link that more than one item could mean stays as it was,
 * and the report names it.
 */
export class Migration114EditableIdentifier extends MigrationBase {
	static override readonly version = 114;

	override readonly version = Migration114EditableIdentifier.version;

	override readonly title = 'Editable Identifier';

	override readonly kind: MigrationKind = 'structure';

	#renames: Promise<Renames> | null = null;

	#renamesOf(): Promise<Renames> {
		this.#renames ??= worldItems().then(renamesOf);
		return this.#renames;
	}

	#rewrite(renames: Renames, source: Json, nodes: unknown[], context?: MigrationContext): void {
		const rewrite = new ReferenceRewrite(renames);
		for (const node of nodes) if (node && typeof node === 'object') rewrite.walk(node as Json);
		for (const identifier of rewrite.kept) {
			context?.note?.(source, localize('NIMBLE.migration.report.identifierKept', { identifier }));
		}
	}

	override async updateItem(source: any, _parent?: any, context?: MigrationContext): Promise<void> {
		const item = namedItem(source);
		if (!item || !source.system) return;
		const renames = await this.#renamesOf();

		const stored = storedAfter(item);
		if ((source.system.identifier ?? '') !== stored) source.system.identifier = stored;

		const before = identifierBefore(item);
		const after = identifierAfter(item);
		if (before !== after) {
			context?.note?.(
				source,
				localize('NIMBLE.migration.report.identifierChanged', { from: before, to: after }),
			);
		}

		const effects = (source.effects ?? []).map((effect: Json) => effect.system);
		this.#rewrite(renames, source, [source.system, ...effects], context);
	}

	override async updateActor(source: any, context?: MigrationContext): Promise<void> {
		const renames = await this.#renamesOf();
		const effects = (source.effects ?? []).map((effect: Json) => effect.system);
		this.#rewrite(renames, source, [source.system, ...effects], context);
	}

	override async updateMessage(source: any, context?: MigrationContext): Promise<void> {
		const renames = await this.#renamesOf();
		this.#rewrite(renames, source, [source.flags?.[SYSTEM_ID], source.system], context);
	}

	/** Language speakers name ancestries by Identifier. Computed again: no name changes. */
	override async afterApply(): Promise<void> {
		const renames = renamesOf(await worldItems());
		const setting = foundry.utils.deepClone(
			game.settings.get(SYSTEM_ID as 'core', LANGUAGE_SETTING as 'rollMode'),
		) as unknown as Json | null;
		if (!setting) return;
		const rewrite = new ReferenceRewrite(renames);
		const speakers = [
			...Object.values(setting.overrides ?? {}).flatMap((entry: any) => entry?.speakers ?? []),
			...(setting.custom ?? []).flatMap((entry: any) => entry?.speakers ?? []),
		];
		for (const speaker of speakers) {
			if (typeof speaker?.ancestry === 'string') {
				speaker.ancestry = rewrite.identifier(speaker.ancestry);
			}
		}
		if (!rewrite.changed) return;
		await game.settings.set(SYSTEM_ID as 'core', LANGUAGE_SETTING as 'rollMode', setting as never);
	}
}

export { identifierAfter, identifierBefore, ReferenceRewrite, renamesOf, storedAfter };
