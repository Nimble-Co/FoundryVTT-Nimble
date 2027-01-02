import type { ReleasedFeature, ReleasedPick } from '#utils/classProgression/planSubclassOptions.ts';
import {
	type ChosenSchoolUpdate,
	chosenSchoolUpdates,
	type SchoolChoices,
	schoolChoicesMadeAt,
	storeChosenSchoolsOnSource,
} from '#utils/spell/chosenSchools.ts';
import { linkNamedFeatureGrants } from '#utils/spell/featureGrantLinks.ts';
import { SUBCLASS_LEVEL } from '#view/dialogs/const/levelUpConstants.ts';

export interface LevelSchoolChoice {
	ruleId: string;
	schools: string[];
}

/** An automation-granted spell a level removed, restored when that level is reverted. */
export interface RemovedSpellRecord {
	uuid: string;
	name: string;
	img: string;
}

/** A spell retagged to another school this level, so level down can restore the original. */
export interface ConvertedSpellRecord {
	uuid: string;
	fromSchool: string;
	toSchool: string;
}

/**
 * What one level made, so level down can take exactly that back.
 *
 * `subclassId`, `schoolChoices`, `hpFollowingMax`, `removedSpells` and `convertedSpells` are
 * absent on an entry written before they were recorded. Undo then falls back to the rules it
 * used before.
 */
export interface LevelUpHistoryEntry {
	level: number;
	hpIncrease: number;
	abilityIncreases: Record<string, number>;
	skillIncreases: Record<string, number>;
	hitDieAdded: boolean;
	classIdentifier: string;
	/** Item ids of class features granted during this level-up (auto + selected). */
	grantedFeatureIds: string[];
	grantedSpellIds: string[];
	/** Features this level removed, restored onto `level` when the level is reverted. */
	releasedFeatures: ReleasedFeature[];
	/** The subclass the level made, or null when it made none. */
	subclassId: string | null | undefined;
	schoolChoices: LevelSchoolChoice[] | null;
	/** The HP the level added to current HP because max HP rose. */
	hpFollowingMax: number | undefined;
	/** Spells this level removed. Absent on an entry written before removals were recorded. */
	removedSpells?: RemovedSpellRecord[];
	/** Spells retagged to a new school this level. Absent on an entry written before. */
	convertedSpells?: ConvertedSpellRecord[];
}

export interface LevelStepItem {
	id: string;
	type: string;
	name?: string;
	img?: string | null;
	system?: { rules?: unknown };
	_stats?: { compendiumSource?: string | null };
}

export interface LevelStepClass {
	id: string;
	identifier: string;
	system: {
		classLevel: number;
		hitDieSize: number;
		hpData: number[];
		abilityScoreData?: Record<string, { value?: unknown } | undefined>;
	};
}

export interface LevelStepActor {
	system: {
		attributes: {
			hp: { value: number };
			hitDice: Record<
				string,
				{ current?: number; temporary?: number; origin?: string[] } | undefined
			>;
		};
		classData: { levels: string[] };
		skills: Record<string, { points: number } | undefined>;
		levelUpHistory: readonly LevelUpHistoryEntry[];
	};
	items: readonly LevelStepItem[];
}

export type LevelStepSource = Record<string, unknown> & { system?: unknown };

export interface LevelChoices {
	/** The HP roll. */
	hpGain: number;
	abilityScore: string | string[] | null;
	skillPointChanges: Record<string, number>;
	subclass: { name: string; parentClass: string; source: LevelStepSource } | null;
	/** The epic boon first, then the class features. */
	featureSources: readonly LevelStepSource[];
	spellSources: readonly LevelStepSource[];
	schoolChoices: SchoolChoices;
	releasedFeatures: readonly ReleasedPick[];
	/** Compendium uuids of automation-granted spells this level removes. */
	removedSpellUuids?: readonly string[];
	/** Spells kept and retagged to a new school. Never removed. */
	convertedSpells?: readonly ConvertedSpellRecord[];
}

export interface LevelStepPlan {
	actorUpdate: Record<string, unknown>;
	classUpdate: Record<string, unknown>;
	/** Each source carries the id it must keep, so the history can name it before the write. */
	createItems: LevelStepSource[];
	deleteItemIds: string[];
	itemUpdates: ChosenSchoolUpdate[];
	/** HP the actor update adds or takes only because max HP moved. */
	hpFollowingMax?: number;
}

export interface LevelApplyPlan extends LevelStepPlan {
	historyEntry: LevelUpHistoryEntry;
	/** The chosen subclass, when it belongs to another class and was not made. */
	refusedSubclass: string | null;
}

export interface LevelUndoPlan extends LevelStepPlan {
	/** Skill points the level added that have since moved to another skill. */
	skillShortfalls: Array<{ skill: string; shortfall: number }>;
}

function withId(
	source: LevelStepSource,
	id: string,
	schoolChoices: SchoolChoices,
): LevelStepSource {
	const copy: LevelStepSource = { ...source, _id: id };
	if (source.system && typeof source.system === 'object') copy.system = { ...source.system };
	storeChosenSchoolsOnSource(copy, schoolChoices);
	return copy;
}

/**
 * Owned spells whose compendium source is in `uuids`. Manual spells, which have no source,
 * are never removed. Matched by the id held now, so a copy granted again this level is not.
 */
function spellsRemovedBy(
	items: readonly LevelStepItem[],
	uuids: readonly string[] | undefined,
): { ids: string[]; records: RemovedSpellRecord[] } {
	const wanted = new Set(uuids ?? []);
	const ids: string[] = [];
	const records: RemovedSpellRecord[] = [];
	if (wanted.size === 0) return { ids, records };

	for (const item of items) {
		if (item.type !== 'spell' || item.id.length === 0) continue;
		const source = item._stats?.compendiumSource;
		if (!source || !wanted.has(source)) continue;
		ids.push(item.id);
		records.push({
			uuid: source,
			name: item.name ?? '',
			img: item.img ?? 'icons/svg/item-bag.svg',
		});
	}
	return { ids, records };
}

function countAbilities(abilityScore: string | string[] | null): Record<string, number> {
	const keys = Array.isArray(abilityScore) ? abilityScore : abilityScore ? [abilityScore] : [];
	const counts: Record<string, number> = {};
	for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
	return counts;
}

function hitDiceAt(actor: LevelStepActor, characterClass: LevelStepClass) {
	const size = String(characterClass.system.hitDieSize);
	const held = actor.system.attributes.hitDice[size];
	return {
		path: `system.attributes.hitDice.${size}`,
		current: held?.current ?? 0,
		temporary: Math.min(Math.max(0, Number(held?.temporary) || 0), held?.current ?? 0),
		origin: held?.origin ?? [],
	};
}

/** One level up: what to write, what to make and remove, and the history entry. */
export function applyLevel(
	actor: LevelStepActor,
	characterClass: LevelStepClass,
	choices: LevelChoices,
	newId: () => string,
): LevelApplyPlan {
	const level = characterClass.system.classLevel + 1;
	const { schoolChoices } = choices;
	const heldIds = new Set(actor.items.map((item) => item.id));

	const subclassFits =
		choices.subclass !== null && choices.subclass.parentClass === characterClass.identifier;
	const subclass =
		subclassFits && choices.subclass
			? withId(choices.subclass.source, newId(), schoolChoices)
			: null;
	const features = choices.featureSources.map((source) => withId(source, newId(), schoolChoices));
	const spells = choices.spellSources.map((source) => withId(source, newId(), schoolChoices));
	linkNamedFeatureGrants(spells, [
		...features.map((source) => ({
			...source,
			id: source._id as string,
			type: String(source.type),
		})),
		...actor.items,
	]);

	const released = choices.releasedFeatures.filter(
		(pick) => pick.id.length > 0 && heldIds.has(pick.id),
	);
	const droppedIds = new Set(released.map((pick) => pick.id));
	const keptSpellUuids = new Set((choices.convertedSpells ?? []).map((spell) => spell.uuid));
	const removedSpells = spellsRemovedBy(
		actor.items,
		(choices.removedSpellUuids ?? []).filter((uuid) => !keptSpellUuids.has(uuid)),
	);
	const deletedIds = new Set([...droppedIds, ...removedSpells.ids]);

	const historyEntry: LevelUpHistoryEntry = {
		level,
		hpIncrease: choices.hpGain,
		abilityIncreases: countAbilities(choices.abilityScore),
		skillIncreases: choices.skillPointChanges,
		hitDieAdded: true,
		classIdentifier: characterClass.identifier,
		grantedFeatureIds: features.map((source) => source._id as string),
		grantedSpellIds: spells.map((source) => source._id as string),
		releasedFeatures: released
			.filter((pick) => pick.uuid.length > 0)
			.map((pick) => ({ uuid: pick.uuid, level: pick.level })),
		subclassId: subclass ? (subclass._id as string) : null,
		schoolChoices: [...schoolChoices].map(([ruleId, schools]) => ({
			ruleId,
			schools: [...schools],
		})),
		hpFollowingMax: choices.hpGain,
		removedSpells: removedSpells.records,
		convertedSpells: [...(choices.convertedSpells ?? [])],
	};

	// Released features leave the earlier entries that granted them; this entry puts them back.
	const priorHistory = actor.system.levelUpHistory.map((entry) => {
		if (!entry.grantedFeatureIds.some((id) => droppedIds.has(id))) return entry;
		return {
			...entry,
			grantedFeatureIds: entry.grantedFeatureIds.filter((id) => !droppedIds.has(id)),
		};
	});

	const hitDice = hitDiceAt(actor, characterClass);
	const actorUpdate: Record<string, unknown> = {
		'system.attributes.hp.value': actor.system.attributes.hp.value + choices.hpGain,
		[hitDice.path]: {
			origin: [...hitDice.origin, characterClass.identifier],
			current: hitDice.current + 1,
		},
		'system.classData.levels': [...actor.system.classData.levels, characterClass.identifier],
	};
	for (const [skill, change] of Object.entries(choices.skillPointChanges)) {
		if (!change) continue;
		actorUpdate[`system.skills.${skill}.points`] =
			(actor.system.skills[skill]?.points ?? 0) + change;
	}
	actorUpdate['system.levelUpHistory'] = [...priorHistory, historyEntry];

	const classUpdate: Record<string, unknown> = {
		'system.classLevel': level,
		'system.hpData': [...characterClass.system.hpData, choices.hpGain],
	};
	if (choices.abilityScore) {
		classUpdate[`system.abilityScoreData.${level}.value`] = choices.abilityScore;
	}

	return {
		actorUpdate,
		classUpdate,
		createItems: [...(subclass ? [subclass] : []), ...features, ...spells],
		deleteItemIds: [...deletedIds],
		itemUpdates: chosenSchoolUpdates(
			actor.items.filter((item) => !deletedIds.has(item.id)),
			schoolChoices,
		),
		hpFollowingMax: choices.hpGain,
		historyEntry,
		refusedSubclass: choices.subclass && !subclassFits ? choices.subclass.name : null,
	};
}

/**
 * The subclasses that undoing the entry removes: the one it made. An entry from before the
 * subclass was recorded removes every subclass at the subclass level or lower.
 */
export function subclassIdsUndone(
	entry: LevelUpHistoryEntry | undefined,
	items: readonly LevelStepItem[],
): string[] {
	if (!entry) return [];
	if (entry.subclassId !== undefined) {
		const { subclassId } = entry;
		return subclassId && items.some((item) => item.id === subclassId) ? [subclassId] : [];
	}
	if (entry.level > SUBCLASS_LEVEL) return [];
	return items.filter((item) => item.type === 'subclass').map((item) => item.id);
}

/**
 * One level down: the mirror of {@link applyLevel} for the last history entry.
 *
 * `restoredSources` holds the compendium source of each feature the level released, by uuid.
 * A feature with no source is not restored.
 */
export function undoLevel(
	actor: LevelStepActor,
	characterClass: LevelStepClass,
	restoredSources: ReadonlyMap<string, LevelStepSource>,
	newId: () => string,
	removedSpellSources: readonly LevelStepSource[] = [],
): LevelUndoPlan | null {
	const history = actor.system.levelUpHistory;
	const entry = history.at(-1);
	if (!entry) return null;

	const { level } = entry;
	const heldIds = new Set(actor.items.map((item) => item.id));

	const schoolChoices: SchoolChoices = entry.schoolChoices
		? new Map(entry.schoolChoices.map((choice) => [choice.ruleId, []]))
		: schoolChoicesMadeAt(actor.items, level);

	// Restored before anything is deleted: a restore that fails leaves both, which the player
	// can sort out; deleting first would not.
	const createItems: LevelStepSource[] = [];
	const restoredIdsByLevel = new Map<number, string[]>();
	for (const feature of entry.releasedFeatures ?? []) {
		const source = feature.uuid ? restoredSources.get(feature.uuid) : undefined;
		if (!source) continue;
		const restored = withId(source, newId(), schoolChoices);
		createItems.push(restored);
		const ids = restoredIdsByLevel.get(feature.level) ?? [];
		ids.push(restored._id as string);
		restoredIdsByLevel.set(feature.level, ids);
	}
	// Restored spells are not put back onto an earlier grant: they were owned, not made, this level.
	for (const source of removedSpellSources) {
		createItems.push(withId(source, newId(), new Map()));
	}

	const deleteItemIds = [
		...new Set([
			...subclassIdsUndone(entry, actor.items),
			...(entry.grantedFeatureIds ?? []).filter((id) => heldIds.has(id)),
			...(entry.grantedSpellIds ?? []).filter((id) => heldIds.has(id)),
		]),
	];
	const deleted = new Set(deleteItemIds);

	const hp = actor.system.attributes.hp.value;
	const hpAfter = Math.max(0, hp - (entry.hpFollowingMax ?? entry.hpIncrease));
	const actorUpdate: Record<string, unknown> = { 'system.attributes.hp.value': hpAfter };
	if (entry.hitDieAdded) {
		const hitDice = hitDiceAt(actor, characterClass);
		actorUpdate[hitDice.path] = {
			origin: hitDice.origin.slice(0, -1),
			current: Math.max(hitDice.temporary, hitDice.current - 1),
		};
	}

	// Clamped at zero: a point moved to another skill since the level up leaves less to take
	// back. Only the table knows where it went, so the shortfall is reported, not taken.
	const skillShortfalls: LevelUndoPlan['skillShortfalls'] = [];
	for (const [skill, change] of Object.entries(entry.skillIncreases)) {
		if (!change) continue;
		const current = actor.system.skills[skill]?.points ?? 0;
		actorUpdate[`system.skills.${skill}.points`] = Math.max(0, current - change);
		const shortfall = change - Math.min(current, change);
		if (shortfall > 0) skillShortfalls.push({ skill, shortfall });
	}

	actorUpdate['system.classData.levels'] = actor.system.classData.levels.slice(0, -1);
	actorUpdate['system.levelUpHistory'] = history.slice(0, -1).map((prior) => {
		const restoredIds = restoredIdsByLevel.get(prior.level);
		if (!restoredIds?.length) return prior;
		return { ...prior, grantedFeatureIds: [...prior.grantedFeatureIds, ...restoredIds] };
	});

	const classUpdate: Record<string, unknown> = {
		'system.classLevel': level - 1,
		'system.hpData': characterClass.system.hpData.slice(0, -1),
	};
	if (characterClass.system.abilityScoreData?.[level]?.value) {
		classUpdate[`system.abilityScoreData.${level}.value`] = '';
	}

	return {
		actorUpdate,
		classUpdate,
		createItems,
		deleteItemIds,
		itemUpdates: chosenSchoolUpdates(
			actor.items.filter((item) => !deleted.has(item.id)),
			schoolChoices,
		),
		hpFollowingMax: hpAfter - hp,
		skillShortfalls,
	};
}

/**
 * Puts a character whose history is shorter than their level back to level 1, or null when
 * the history fits the level. Only the level and the records of the levels are reset.
 */
export function resetToLevelOne(
	actor: LevelStepActor,
	characterClass: LevelStepClass,
): LevelStepPlan | null {
	const { classLevel } = characterClass.system;
	if (classLevel <= 1 || actor.system.levelUpHistory.length >= classLevel - 1) return null;

	const classUpdate: Record<string, unknown> = {
		'system.classLevel': 1,
		'system.hpData': characterClass.system.hpData.slice(0, 1),
	};
	for (let level = 2; level <= classLevel; level++) {
		classUpdate[`system.abilityScoreData.${level}.value`] = '';
	}

	return {
		actorUpdate: {
			'system.levelUpHistory': [],
			'system.classData.levels': actor.system.classData.levels.slice(0, 1),
		},
		classUpdate,
		createItems: [],
		deleteItemIds: actor.items.filter((item) => item.type === 'subclass').map((item) => item.id),
		itemUpdates: [],
	};
}
