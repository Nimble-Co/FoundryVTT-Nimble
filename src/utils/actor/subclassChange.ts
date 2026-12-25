import { SUBCLASS_LEVEL } from '#view/dialogs/const/levelUpConstants.ts';
import type { LevelStepSource, LevelUpHistoryEntry } from './levelStep.ts';

export interface SubclassChangeItem {
	id: string;
	type: string;
	system?: { subclass?: boolean; class?: string; group?: string };
}

/** The subclass a change replaces: its item and the `system.group` of its features. */
export interface OutgoingSubclass {
	id: string;
	featureGroup: string;
}

export interface SubclassChangePlan {
	/** Each source carries the id it must keep, so the history can name it before the write. */
	createItems: LevelStepSource[];
	deleteItemIds: string[];
	history: LevelUpHistoryEntry[];
}

/**
 * The features of the outgoing subclass that a level gave. A feature the player added by hand is
 * in no history entry, so it stays.
 */
export function outgoingSubclassFeatureIds(
	items: readonly SubclassChangeItem[],
	history: readonly LevelUpHistoryEntry[],
	parentClass: string,
	outgoing: OutgoingSubclass | null,
): string[] {
	if (!outgoing) return [];
	const granted = new Set(history.flatMap((entry) => entry.grantedFeatureIds ?? []));
	return items
		.filter(
			(item) =>
				item.type === 'feature' &&
				item.system?.subclass === true &&
				item.system.class === parentClass &&
				item.system.group === outgoing.featureGroup &&
				granted.has(item.id),
		)
		.map((item) => item.id);
}

/**
 * A subclass that arrives outside the level-up: the subclass and the features of each level the
 * hero has, written into the history of that level, so level down takes back exactly what a
 * level-up would have. The outgoing subclass leaves with the features its levels gave.
 */
export function planSubclassChange(input: {
	items: readonly SubclassChangeItem[];
	history: readonly LevelUpHistoryEntry[];
	parentClass: string;
	outgoing: OutgoingSubclass | null;
	subclass: LevelStepSource;
	featuresByLevel: ReadonlyMap<number, readonly LevelStepSource[]>;
	newId: () => string;
}): SubclassChangePlan {
	const { history, outgoing, newId } = input;
	const subclass: LevelStepSource = { ...input.subclass, _id: newId() };
	const subclassId = subclass._id as string;

	const featureIdsByLevel = new Map<number, string[]>();
	const features: LevelStepSource[] = [];
	for (const [level, sources] of input.featuresByLevel) {
		for (const source of sources) {
			const copy: LevelStepSource = { ...source, _id: newId() };
			features.push(copy);
			featureIdsByLevel.set(level, [...(featureIdsByLevel.get(level) ?? []), copy._id as string]);
		}
	}

	const deleteItemIds = [
		...(outgoing ? [outgoing.id] : []),
		...outgoingSubclassFeatureIds(input.items, history, input.parentClass, outgoing),
	];
	const deleted = new Set(deleteItemIds);

	return {
		createItems: [subclass, ...features],
		deleteItemIds,
		history: history.map((entry) => ({
			...entry,
			grantedFeatureIds: [
				...(entry.grantedFeatureIds ?? []).filter((id) => !deleted.has(id)),
				...(featureIdsByLevel.get(entry.level) ?? []),
			],
			...(entry.level === SUBCLASS_LEVEL ? { subclassId } : {}),
		})),
	};
}
