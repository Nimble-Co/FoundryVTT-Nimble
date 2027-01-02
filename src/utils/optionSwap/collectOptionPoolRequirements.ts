import type { SubclassFeatureIndex } from '#types/subclassFeatures.d.ts';
import getClassFeaturesFromIndex, {
	type ClassFeatureIndex,
} from '#utils/classProgression/getClassFeatures.ts';
import getSubclassFeaturesFromIndex from '#utils/classProgression/getSubclassFeatures.ts';
import {
	type FeatureGroupReplacements,
	replacedOption,
} from '#utils/optionSwap/featureGroupReplacements.ts';
import isLevelUpOptionApplicable from '#utils/optionSwap/isLevelUpOptionApplicable.ts';
import companionOptions from '#utils/summons/companionOptions.ts';
import { toSnapshotId } from '../../migration/compendiumSourceId.ts';
import type { HeldFeature } from './collectHeldPicks.ts';

/** One level's demand on one option pool: a set of feature groups a class asks a pick from. */
export interface OptionPoolRequirement {
	level: number;
	poolGroups: string[];
	/** Items an alternative at this level grants outright, offered alongside the groups' members. */
	extraCandidateUuids: string[];
	/** The subset of `extraCandidateUuids` whose grant rule allows a duplicate, so a pick may repeat. */
	repeatableUuids: string[];
	requiredCount: number;
	displayName: string | null;
	optionLabel: string | null;
}

/** The grant rules among an option's rules. */
function grantRules(rules: ReadonlyArray<Record<string, unknown>>): Record<string, unknown>[] {
	return rules.filter(
		(rule) => rule.type === 'grantItem' && typeof rule.uuid === 'string' && rule.uuid,
	);
}

/** The uuids an option's rules grant outright. */
function grantedUuids(rules: ReadonlyArray<Record<string, unknown>>): string[] {
	return grantRules(rules).map((rule) => rule.uuid as string);
}

/**
 * The uuids an option's rules grant with duplicates allowed. The rules on a level-up option
 * are raw objects, so no schema default reaches them: an unauthored flag reads as off.
 */
function duplicateAllowedUuids(rules: ReadonlyArray<Record<string, unknown>>): string[] {
	return grantRules(rules)
		.filter((rule) => rule.allowDuplicate === true)
		.map((rule) => rule.uuid as string);
}

/** The character's subclass, whose features can also ask for picks at a level. */
export interface SubclassScope {
	index: SubclassFeatureIndex;
	/** The `system.group` of the subclass's features. */
	featureGroup: string;
}

/** What a character's level-up options draw from, beyond the class itself. */
export interface OptionScope {
	/** Items that show which configured trades the player took, even on imported sheets. */
	heldFeatures?: readonly HeldFeature[];
	/** The extra feature groups the class reads, such as a group that two classes share. */
	groupIdentifiers?: string[];
	subclass?: SubclassScope | null;
	/** The groups that the character's rules name in place of the groups an option names. */
	replacements?: FeatureGroupReplacements;
}

/** Order-independent identity for an option pool, so the same groups always resolve to one bucket. */
export function buildOptionPoolKey(groups: readonly string[]): string {
	return [...groups].sort().join('+');
}

/**
 * What each level from 1 to `classLevel` asks the character to pick from an option pool.
 *
 * A level whose feature offers a choice between alternatives is folded into one requirement
 * naming every group any alternative could draw from. It counts once, whichever way the choice
 * went.
 *
 * Every option is an item on the sheet, so every level is counted. Such a level must not be
 * skipped again: skipping is what hid a deleted pick at that level from the sheet.
 *
 * A subclass feature's level-up option adds its picks to the pool it names. It does not name
 * the pool, so its feature name is not the heading.
 */
export default async function collectOptionPoolRequirements(
	index: ClassFeatureIndex,
	classIdentifier: string,
	classLevel: number,
	{
		groupIdentifiers = [],
		subclass = null,
		replacements = new Map(),
		heldFeatures = [],
	}: OptionScope = {},
): Promise<OptionPoolRequirement[]> {
	const requirements: OptionPoolRequirement[] = [];
	const sources = heldFeatures.flatMap((item) => item.compendiumSource ?? []);
	const held = new Set(sources.map(toSnapshotId));
	const traded = new Set<string>();

	for (let level = 1; level <= classLevel; level++) {
		// An empty owned set asks the resolver what the level demands, independent of what the
		// character has — the comparison against owned features happens below.
		const offered = await getClassFeaturesFromIndex(
			index,
			classIdentifier,
			level,
			{},
			groupIdentifiers,
		);

		for (const [groupName, group] of offered.selectionGroups) {
			requirements.push({
				level,
				poolGroups: [groupName],
				extraCandidateUuids: [],
				repeatableUuids: [],
				requiredCount: group.selectionCount,
				displayName: group.displayName ?? null,
				optionLabel: null,
			});
		}

		const subclassFeatures = subclass
			? await getSubclassFeaturesFromIndex(
					subclass.index,
					classIdentifier,
					subclass.featureGroup,
					level,
				)
			: [];

		for (const feature of [...offered.optionFeatures, ...subclassFeatures]) {
			const applicable = (feature.system.levelUpOptions ?? [])
				.filter((option) => isLevelUpOptionApplicable(option, level))
				.map((option) => replacedOption(option, replacements));
			if (applicable.length === 0) continue;

			// A companion ability occupies the same slot as a regular pick, whether
			// selected in an exchange or at a later level. Only the owned size qualifies.
			const companion = applicable.some((option) => option.companion)
				? companionOptions(applicable, sources).base?.companion
				: undefined;
			if (companion) {
				const pool = requirements.find((entry) => entry.poolGroups.includes(companion.group));
				pool?.extraCandidateUuids.push(...companion.abilities);
				continue;
			}

			// The full grant set distinguishes a trade from a plain choice sharing the same base ability.
			// Retire the earliest slots only. Later levels still offer their own picks.
			for (const option of applicable) {
				const cost = option.releases;
				if (!feature.uuid || !cost?.group || !cost.count || traded.has(feature.uuid)) continue;
				const grants = grantedUuids((option.rules ?? []).filter((rule) => !rule.disabled));
				if (!grants.length || !grants.every((uuid) => held.has(toSnapshotId(uuid)))) continue;
				let remaining = cost.count;
				for (const earlier of requirements) {
					if (earlier.level >= level || !earlier.poolGroups.includes(cost.group)) continue;
					const used = Math.min(remaining, earlier.requiredCount);
					earlier.requiredCount -= used;
					remaining -= used;
					if (!remaining) break;
				}
				traded.add(feature.uuid);
			}

			const poolGroups = [...new Set(applicable.flatMap((option) => option.selectionGroups ?? []))];
			// Alternatives that only grant items have nothing to draw a pool from.
			if (poolGroups.length === 0) continue;

			const [option] = applicable;
			const isSingle = applicable.length === 1;

			requirements.push({
				level,
				poolGroups,
				extraCandidateUuids: applicable.flatMap((candidate) => grantedUuids(candidate.rules ?? [])),
				repeatableUuids: applicable.flatMap((candidate) =>
					duplicateAllowedUuids(candidate.rules ?? []),
				),
				// Compendium options may leave the count unset, meaning a single pick. A choice
				// between alternatives is one pick whichever way it went.
				requiredCount: isSingle ? (option.selectionCount ?? 1) : 1,
				displayName: feature.system.subclass ? null : (feature.name ?? null),
				optionLabel: isSingle ? option.label || null : null,
			});
		}
	}

	return requirements.filter((requirement) => requirement.requiredCount > 0);
}
