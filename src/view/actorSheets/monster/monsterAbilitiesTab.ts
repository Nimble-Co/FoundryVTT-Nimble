import type { RowUses } from '../parts/types.ts';
import { type EndActorTransformView, endActorTransformView } from '../shared/actorTransformView.ts';
import type { DragDescriptor } from '../shared/drag.ts';
import { activationOf, isMonsterFeature, rawDescriptionOf } from '../shared/itemFields.ts';
import { plainText } from '../shared/plainText.ts';
import { type UnusableGroupView, unusableGroup } from '../shared/unusableGroup.ts';
import type { MonsterIntent } from './monsterIntent.ts';
import type { ReorderEntry } from './monsterReorder.ts';
import type { MonsterActorLike, MonsterItemLike, MonsterSheetContext } from './monsterSource.ts';

const ABILITIES = 'NIMBLE.actorSheet.monster.abilities';
const SHARED = 'NIMBLE.actorSheet.shared';

/** The groups of the Abilities tab, in this order. An attack sequence is in the Actions group. */
export type MonsterAbilityGroupId = 'feature' | 'action' | 'bloodied' | 'lastStand';
const GROUPS: MonsterAbilityGroupId[] = ['feature', 'action', 'bloodied', 'lastStand'];

/** A question in a ConfirmBar under the entry; Yes sends the intent. */
export interface MonsterAsk {
	/** the label of the control that asks */
	label: string;
	question: string;
	confirmLabel: string;
	intent: MonsterIntent;
}

/** Edit mode: the uses left of a charge pool, as a number that you type. */
export interface MonsterUsesField {
	poolId: string;
	label: string;
	value: number;
	max: number;
	/** The book gives no cap: show the count alone. */
	hideMax?: boolean;
	per: string;
}

interface EntryBase {
	id: string;
	name: string;
	/** the pen: open the item window */
	edit: { label: string; intent: MonsterIntent };
	/** edit mode: the trash button, which asks first; null: the user cannot change the monster */
	remove: MonsterAsk | null;
	/** null: the user cannot change the monster */
	drag: DragDescriptor | null;
	reorder: ReorderEntry;
}

/** One ability: a card that rolls or posts. */
export interface MonsterCardView extends EntryBase {
	kind: 'card';
	img: string;
	/** it has activation effects: a click opens the roll window; else it posts to chat */
	roll: boolean;
	range?: string;
	uses?: RowUses;
	fields: MonsterUsesField[];
	/** plain text */
	description: string;
	/** the description as Foundry enriched it, once the sheet has it */
	descriptionHtml?: string;
	/** under an attack sequence */
	nested: boolean;
	/** null: the monster cannot use it while transformed */
	use: { label: string; intent: MonsterIntent } | null;
}

/** The note of an attack sequence, above the actions that it holds. */
export interface MonsterSequenceView extends EntryBase {
	kind: 'sequence';
	/** plain text */
	text: string;
	html?: string;
}

/** An item with no description and no effects: a heading line. */
export interface MonsterHeadingView extends EntryBase {
	kind: 'heading';
}

export type MonsterAbilityEntry = MonsterCardView | MonsterSequenceView | MonsterHeadingView;

export interface MonsterAbilityGroup {
	id: MonsterAbilityGroupId;
	label: string;
	tone?: 'bloodied' | 'lastStand';
	entries: MonsterAbilityEntry[];
	/** the last card of the Actions while transformed */
	end?: EndActorTransformView & { description: string };
}

export interface MonsterAbilitiesTabView {
	groups: MonsterAbilityGroup[];
	nearby: {
		label: string;
		entries: { id: string; name: string; img: string; source: string; intent: MonsterIntent }[];
	} | null;
	/** the line when the monster has no abilities */
	empty: string;
	/** while transformed: the abilities that the monster cannot use, which you can still read, edit and delete */
	unusable: UnusableGroupView<MonsterAbilityEntry> | null;
	/** the ids of the cards with text, for Expand all, the Unusable ones too */
	cardIds: string[];
	/** edit mode; null: the user cannot change the monster */
	createFeature: { label: string; intent: MonsterIntent } | null;
}

const subtypeOf = (item: MonsterItemLike) => String(item.system.subtype || 'feature');
const hasRoll = (item: MonsterItemLike) =>
	((activationOf(item).effects ?? []) as unknown[]).length > 0;
const groupOf = (item: MonsterItemLike): MonsterAbilityGroupId => {
	if (!isMonsterFeature(item)) return hasRoll(item) ? 'action' : 'feature';
	const subtype = subtypeOf(item);
	return subtype === 'attackSequence' ? 'action' : (subtype as MonsterAbilityGroupId);
};
const bySort = (items: MonsterItemLike[]) => [...items].sort((a, b) => a.sort - b.sort);

/** Loose actions first, then each attack sequence with the actions that it holds. */
function actionOrder(
	items: MonsterItemLike[],
): { item: MonsterItemLike; parentId: string | null }[] {
	const sequences = bySort(items.filter((item) => subtypeOf(item) === 'attackSequence'));
	const sequenceIds = new Set(sequences.map((item) => item.id));
	const parentOf = (item: MonsterItemLike) => {
		const parent = String(item.system.parentItemId ?? '');
		return sequenceIds.has(parent) ? parent : null;
	};
	const actions = bySort(items.filter((item) => subtypeOf(item) !== 'attackSequence'));
	return [
		...actions.filter((item) => !parentOf(item)).map((item) => ({ item, parentId: null })),
		...sequences.flatMap((sequence) => [
			{ item: sequence, parentId: null },
			...actions
				.filter((item) => parentOf(item) === sequence.id)
				.map((item) => ({ item, parentId: sequence.id })),
		]),
	];
}

function rangeOf(item: MonsterItemLike, context: MonsterSheetContext): string | undefined {
	const targets = (activationOf(item).targets ?? {}) as { attackType?: string; distance?: number };
	if (targets.attackType !== 'reach' && targets.attackType !== 'range') return undefined;
	return context.format(`${SHARED}.${targets.attackType}`, {
		distance: String(targets.distance ?? 1),
	});
}

const perOf = (per: string | null, context: MonsterSheetContext) =>
	per ? context.localize(`${SHARED}.per.${per}`) : undefined;

function usesOf(item: MonsterItemLike, context: MonsterSheetContext): RowUses | undefined {
	const pool = context.itemPools[item.id]?.[0];
	if (!pool) return undefined;
	return {
		left: pool.current,
		max: pool.max,
		hideMax: pool.hideMax,
		per: perOf(pool.per, context),
	};
}

function fieldsOf(item: MonsterItemLike, context: MonsterSheetContext): MonsterUsesField[] {
	return (context.itemPools[item.id] ?? []).map((pool) => ({
		poolId: pool.id,
		label: context.format(`${SHARED}.usesOf`, { name: item.name, pool: pool.label }),
		value: pool.current,
		max: pool.max,
		hideMax: pool.hideMax,
		per: perOf(pool.per, context) ?? '',
	}));
}

function removeOf(item: MonsterItemLike, context: MonsterSheetContext): MonsterAsk | null {
	if (!context.editable) return null;
	const { localize, format } = context;
	return {
		label: format(`${SHARED}.deleteName`, { name: item.name }),
		question: format(`${SHARED}.deleteQuestion`, { name: item.name }),
		confirmLabel: localize(`${SHARED}.delete`),
		intent: { kind: 'deleteItem', itemId: item.id },
	};
}

function entryOf(
	item: MonsterItemLike,
	group: MonsterAbilityGroupId,
	parentId: string | null,
	context: MonsterSheetContext,
): MonsterAbilityEntry {
	const { format } = context;
	const raw = rawDescriptionOf(item);
	const description = plainText(raw);
	const sequence = subtypeOf(item) === 'attackSequence';
	const base: EntryBase = {
		id: item.id,
		name: item.name,
		edit: {
			label: format('NIMBLE.prompts.configureItem', { name: item.name }),
			intent: { kind: 'openItem', itemId: item.id },
		},
		remove: removeOf(item, context),
		drag: context.editable ? { kind: 'item', uuid: item.uuid } : null,
		reorder: {
			id: item.id,
			group,
			sequence,
			parentId,
			...(isMonsterFeature(item) ? {} : { cannotNest: true }),
		},
	};
	if (sequence) {
		return {
			...base,
			kind: 'sequence',
			text: description,
			html: context.enrichedDescriptions[item.id],
		};
	}
	const roll = hasRoll(item);
	if (!description && !roll) return { ...base, kind: 'heading' };
	return {
		...base,
		kind: 'card',
		img: item.img,
		roll,
		range: rangeOf(item, context),
		uses: usesOf(item, context),
		fields: fieldsOf(item, context),
		description,
		descriptionHtml: context.enrichedDescriptions[item.id],
		nested: parentId !== null,
		use: {
			label: format(`NIMBLE.actorSheet.parts.abilityCard.${roll ? 'roll' : 'post'}`, {
				name: item.name,
			}),
			intent: { kind: 'activate', itemId: item.id },
		},
	};
}

const hasText = (entry: MonsterAbilityEntry) => entry.kind === 'card' && !!entry.description;

/** Not in an attack sequence, not sorted by a drag, and not used. */
function unusableEntry(entry: MonsterAbilityEntry): MonsterAbilityEntry {
	return entry.kind === 'card' ? { ...entry, drag: null, use: null } : { ...entry, drag: null };
}

/**
 * The abilities of the monster in their groups, in the hand-sorted order of the `sort` field. While
 * transformed, the Unusable abilities are in their own group.
 */
export function monsterAbilitiesTab(
	actor: MonsterActorLike,
	context: MonsterSheetContext,
): MonsterAbilitiesTabView {
	const abilities = actor.items.filter((item) => GROUPS.includes(groupOf(item)));
	const { localize } = context;
	const end = endActorTransformView(actor.form, localize);
	const unusable: MonsterAbilityEntry[] = [];
	const groups = GROUPS.map((id): MonsterAbilityGroup => {
		const items = abilities.filter((item) => groupOf(item) === id);
		const ordered =
			id === 'action'
				? actionOrder(items)
				: bySort(items).map((item) => ({ item, parentId: null }));
		for (const { item } of ordered) {
			if (item.unusable) unusable.push(unusableEntry(entryOf(item, id, null, context)));
		}
		return {
			id,
			label: context.localize(`${ABILITIES}.groups.${id}`),
			...(id === 'bloodied' || id === 'lastStand' ? { tone: id } : {}),
			entries: ordered
				.filter(({ item }) => !item.unusable)
				.map(({ item, parentId }) => entryOf(item, id, parentId, context)),
			...(id === 'action' && end
				? {
						end: {
							...end,
							description: localize('NIMBLE.actorSheet.shared.endTransformationFree'),
						},
					}
				: {}),
		};
	}).filter((group) => group.entries.length > 0 || group.end);
	return {
		groups,
		nearby: actor.nearbyOffers?.length
			? {
					label: localize('NIMBLE.actorSheet.hero.actions.groups.nearby'),
					entries: actor.nearbyOffers.map((offer) => ({
						id: offer.offerId,
						name: offer.name,
						img: offer.img,
						source: context.format('NIMBLE.actorSheet.hero.actions.nearbyFrom', {
							source: offer.sourceName,
						}),
						intent: { kind: 'useNearbyOffer', offerId: offer.offerId },
					})),
				}
			: null,
		unusable: unusableGroup(unusable, 'abilities', actor.form, context),
		empty: context.localize(`${ABILITIES}.empty`),
		cardIds: [
			...groups.flatMap((group) => [
				...group.entries.filter(hasText).map((entry) => entry.id),
				...(group.end ? [group.end.id] : []),
			]),
			...unusable.filter(hasText).map((entry) => entry.id),
		],
		createFeature: context.editable
			? {
					label: context.localize('NIMBLE.npcSheet.createFeature'),
					intent: { kind: 'createFeature' },
				}
			: null,
	};
}
