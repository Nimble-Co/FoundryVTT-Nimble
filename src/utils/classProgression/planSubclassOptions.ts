import isLevelUpOptionApplicable from '#utils/optionSwap/isLevelUpOptionApplicable.ts';

/** A feature reduced to the fields the subclass option plan reads. */
export interface ChoiceFeature {
	id?: string | null;
	uuid?: string | null;
	system?: {
		subclass?: boolean;
		group?: string;
		levelUpOptions?: ChoiceOption[];
	};
	_stats?: { compendiumSource?: string | null };
}

/** Owned features of `group` a level-up option gives up, earliest first. */
export interface OptionReleases {
	group: string;
	count: number;
}

export interface CompanionChoice extends OptionReleases {
	creatureLabel: string;
	abilities: string[];
	creatures: string[];
	image: string;
}

interface ChoiceOption {
	companion?: CompanionChoice | null;
	selectionGroups?: string[];
	id: string;
	applyAtLevels?: number[];
	rules?: ReadonlyArray<Record<string, unknown>>;
	releases?: OptionReleases;
}

/** A feature a level removed: the compendium uuid to restore it from, and the level that granted it. */
export interface ReleasedFeature {
	uuid: string;
	level: number;
}

/** An owned feature a chosen option gives up. `uuid` is empty when it cannot be restored. */
export interface ReleasedPick extends ReleasedFeature {
	id: string;
}

interface HistoryEntry {
	level: number;
	grantedFeatureIds?: string[];
}

/**
 * Splits this level's subclass features into the option picker and the
 * auto-grant list, and names the owned features the chosen options release.
 *
 * A subclass feature with a level-up option is a choice, not an automatic grant.
 * Items that those options grant stay off the auto-grant list at every later
 * level, including ones where the option itself no longer applies, so an option
 * the player did not choose never arrives on its own.
 */
export default function planSubclassOptions<T extends ChoiceFeature>(input: {
	incoming: readonly T[];
	owned: readonly ChoiceFeature[];
	level: number;
	selectedOptions?: ReadonlyMap<string, string>;
	/** For each parent feature, map an owned pick id to its new ability uuid. */
	exchanges?: ReadonlyMap<string, ReadonlyMap<string, string>>;
	history: readonly HistoryEntry[];
}): { optionFeatures: T[]; autoGrant: T[]; release: ReleasedPick[]; exchanged: string[] } {
	const sources = choiceSources(input.incoming, input.owned);
	const granted = grantedUuids(sources);
	const optionFeatures: T[] = [];
	const autoGrant: T[] = [];

	for (const feature of input.incoming) {
		const applicable = (feature.system?.levelUpOptions ?? []).filter((option) =>
			isLevelUpOptionApplicable({ applyAtLevels: option.applyAtLevels ?? [] }, input.level),
		);
		if (applicable.length > 0) {
			optionFeatures.push(feature);
			continue;
		}
		if (feature.uuid && granted.has(feature.uuid)) continue;
		autoGrant.push(feature);
	}

	// Option ids are local to a feature. A different feature or an earlier level can reuse them.
	const release: ReleasedPick[] = [];
	const exchanged: string[] = [];
	for (const feature of optionFeatures) {
		const selected = feature.uuid && input.selectedOptions?.get(feature.uuid);
		if (!selected) continue;
		const option = feature.system?.levelUpOptions?.find(
			(candidate) =>
				candidate.id === selected &&
				isLevelUpOptionApplicable({ applyAtLevels: candidate.applyAtLevels ?? [] }, input.level),
		);
		const companion = option?.companion;
		if (companion && feature.uuid) {
			const swaps = input.exchanges?.get(feature.uuid);
			const eligible = earliestOfGroup(input.owned, input.history, companion);
			for (const pick of eligible) {
				const uuid = swaps?.get(pick.id);
				if (!uuid || !pick.uuid || !companion.abilities.includes(uuid)) continue;
				if (exchanged.includes(uuid) || release.some((other) => other.id === pick.id)) continue;
				if (input.owned.some((item) => item._stats?.compendiumSource === uuid)) continue;
				release.push(pick);
				exchanged.push(uuid);
			}
			continue;
		}
		const cost = option?.releases;
		if (!cost?.group || cost.count <= 0) continue;
		const remaining = input.owned.filter((item) => !release.some((pick) => pick.id === item.id));
		release.push(...earliestOfGroup(remaining, input.history, cost));
	}
	return { optionFeatures, autoGrant, release, exchanged };
}

/** Subclass features that carry the choice, incoming first, each object once. */
function choiceSources(
	incoming: readonly ChoiceFeature[],
	owned: readonly ChoiceFeature[],
): ChoiceFeature[] {
	const sources: ChoiceFeature[] = [];
	for (const feature of [...incoming, ...owned]) {
		if (feature.system?.subclass !== true) continue;
		if (sources.includes(feature)) continue;
		sources.push(feature);
	}
	return sources;
}

function grantUuid(rule: Record<string, unknown>): string | null {
	if (rule.type !== 'grantItem' || typeof rule.uuid !== 'string' || rule.uuid.length === 0) {
		return null;
	}
	return rule.uuid;
}

function grantedUuids(sources: readonly ChoiceFeature[]): Set<string> {
	const uuids = new Set<string>();
	for (const feature of sources) {
		for (const option of feature.system?.levelUpOptions ?? []) {
			for (const uuid of option.companion?.abilities ?? []) uuids.add(uuid);
			for (const rule of option.rules ?? []) {
				const uuid = grantUuid(rule);
				if (uuid) uuids.add(uuid);
			}
		}
	}
	return uuids;
}

/** The owned features of a group, by the level that granted them, then by id. */
export function earliestOfGroup(
	owned: readonly ChoiceFeature[],
	history: readonly HistoryEntry[],
	releases: OptionReleases,
): ReleasedPick[] {
	const picks: ReleasedPick[] = [];
	for (const feature of owned) {
		const id = feature.id;
		if (!id || feature.system?.group !== releases.group) continue;
		const entry = history.find((row) => (row.grantedFeatureIds ?? []).includes(id));
		picks.push({
			id,
			uuid: feature._stats?.compendiumSource ?? '',
			level: entry?.level ?? Number.MAX_SAFE_INTEGER,
		});
	}
	return picks
		.sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
		.slice(0, releases.count);
}
