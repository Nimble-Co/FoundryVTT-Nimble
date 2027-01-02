import type { NimbleFeatureItem } from '#documents/item/feature.js';
import type { ClassFeatureResult } from '#types/components/ClassFeatureSelection.d.ts';
import type { ExpandableDocumentItem } from '#types/components/ExpandableDocumentList.d.ts';
import type { EpicBoonChoice, SubclassChoice } from '#types/components/LevelUpChoices.d.ts';
import type { OnlyCostOption } from '#types/components/LevelUpSpellCard.d.ts';
import type { FormulaActor } from '#types/formulaReferences.d.ts';
import generateBlankSkillSet from '#utils/actor/generateBlankSkillSet.ts';
import { actorWithMaxHpGain, averageHpGainOf } from '#utils/actor/levelUpHpGain.ts';
import buildSubclassFeatureIndex from '#utils/classProgression/buildSubclassFeatureIndex.ts';
import getClassFeaturesFromIndex, {
	buildClassFeatureIndex,
	type ClassFeatureIndex,
} from '#utils/classProgression/getClassFeatures.ts';
import getEpicBoons from '#utils/classProgression/getEpicBoons.ts';
import getSubclassChoices from '#utils/classProgression/getSubclassChoices.ts';
import getSubclassFeaturesFromIndex from '#utils/classProgression/getSubclassFeatures.ts';
import planSubclassOptions, {
	type ChoiceFeature,
	type ReleasedPick,
} from '#utils/classProgression/planSubclassOptions.ts';
import subclassFeatureGroup from '#utils/classProgression/subclassFeatureGroup.ts';
import getChoicesFromCompendium from '#utils/documents/getChoicesFromCompendium.ts';
import localize from '#utils/localize.ts';
import collectOptionPoolCandidates from '#utils/optionSwap/collectOptionPoolCandidates.ts';
import {
	featureGroupReplacementsOf,
	replacedOption,
} from '#utils/optionSwap/featureGroupReplacements.ts';
import isLevelUpOptionApplicable from '#utils/optionSwap/isLevelUpOptionApplicable.ts';
import { onlyCostOptionsOfNamedGrant } from '#utils/spell/featureGrantLinks.ts';
import type { SpellIndex, SpellIndexEntry } from '#utils/spell/getSpells.js';
import { buildSpellIndex } from '#utils/spell/getSpells.ts';
import { getSpellsFromIndex } from '#utils/spell/getSpellsFromIndex.ts';
import { schoolToDamageType } from '#utils/spell/spellDamageType.ts';
import type { SchoolSelectionGroup, SpellSelectionGroup } from './characterCreation/types.js';
import { EPIC_BOON_LEVEL, SUBCLASS_LEVEL } from './const/levelUpConstants.ts';
import {
	collectKnownSchools,
	collectSchoolRemovals,
	collectSpellGrants,
	collectSpellRemovals,
	collectSpellRestrictions,
	type RulesArray,
	type SpellRemovalEntry,
	type SpellRestriction,
} from './spellGrantUtils.ts';

/** A player-chosen exception spell to keep and retag to a new school. */
interface ConvertedSpell {
	uuid: string;
	toSchool: string;
	toDamageType: string | null;
}

/** Structural type for what the factory accesses on a class item */
interface ClassItemShape {
	system?: { classLevel?: number; groupIdentifiers?: string[]; hitDieSize?: number };
	identifier: string;
}

/** A sheet item reduced to the fields level-up reads. */
interface LevelUpItem extends ChoiceFeature {
	type: string;
	name?: string;
	img?: string | null;
	system?: ChoiceFeature['system'] & {
		rules?: Array<{ type: string; [key: string]: unknown }>;
		school?: string;
		tier?: number;
		parentClass?: string;
	};
}

/** Structural type for what the factory accesses on the actor document */
interface LevelUpDocument extends FormulaActor {
	classes: Record<string, ClassItemShape | undefined>;
	items: Array<LevelUpItem>;
	system?: {
		levelUpHistory?: Array<{ level: number; grantedFeatureIds?: string[] }>;
		attributes?: { hitDiceSizeBonus?: number };
	};
}

/**
 * Creates reactive state for the CharacterLevelUpDialog component.
 *
 * Manages all level-up form state including ability scores, skill points,
 * subclass/boon selection, class features, spell grants, and form completion validation.
 */
export function createLevelUpState(
	getDocument: () => LevelUpDocument,
	getDialog: () => { submit(data: Record<string, unknown>): void },
) {
	const { forms, levelUpDialog } = CONFIG.NIMBLE;

	const boons = getChoicesFromCompendium('boon');

	// Derived character info
	const characterClass = $derived(
		getDocument()?.classes
			? (Object.values(getDocument().classes)[0] as ClassItemShape | undefined)
			: undefined,
	);
	const level = $derived(characterClass?.system?.classLevel ?? 1);
	const levelingTo = $derived(level + 1);

	// Subclass state (level 3)
	let subclasses: SubclassChoice[] = $state([]);
	const hasSubclassSelection = $derived(
		levelingTo === SUBCLASS_LEVEL &&
			!(getDocument().items ?? []).some(
				(item) =>
					item.type === 'subclass' && item.system?.parentClass === characterClass?.identifier,
			),
	);

	// Epic boon state (level 19)
	let epicBoons: EpicBoonChoice[] = $state([]);
	const hasEpicBoonSelection = $derived(levelingTo === EPIC_BOON_LEVEL);

	// Load subclasses filtered by parent class when leveling to 3
	$effect(() => {
		if (hasSubclassSelection && characterClass) {
			getSubclassChoices(characterClass.identifier)
				.then((choices) => {
					subclasses = choices;
				})
				.catch((err) => {
					console.warn('Nimble | Failed to load subclass choices:', err);
				});
		}
	});

	// Load epic boons when leveling to 19
	$effect(() => {
		if (hasEpicBoonSelection) {
			getEpicBoons()
				.then((choices) => {
					epicBoons = choices;
				})
				.catch((err) => {
					console.warn('Nimble | Failed to load epic boons:', err);
				});
		}
	});

	// Form state
	let chooseBoon = $state(false);
	let hitPointRollSelection = $state('roll');
	let selectedAbilityScores: string[] | string | null = $state(null);
	let lastSelectedAbilityScores: string[] | string | null = $state(null);
	let selectedBoon: string | null = $state(null);
	let selectedSubclass: ExpandableDocumentItem | null = $state(null);
	let selectedEpicBoon: ExpandableDocumentItem | null = $state(null);
	let skillPointChanges = $state(generateBlankSkillSet());
	let hasStatIncrease = $state(false);
	let skillPointsOverMax = $state(false);

	// Class features state
	let classFeatures: ClassFeatureResult | null = $state(null);
	// Retained so option pickers can resolve their sub-item pools from the same index
	// rather than re-scanning the compendium packs.
	let classFeatureIndex: ClassFeatureIndex | null = $state(null);
	let selectedClassFeatures: Map<string, NimbleFeatureItem[]> = $state(new Map());
	let selectedFeatureOptions: Map<string, string> = $state(new Map());
	let selectedOptionSubItems: Map<string, string[]> = $state(new Map());
	let featuresLoading = $state(true);

	// Spell grants state
	let resolvedSpellIndex = $state<SpellIndex | null>(null);
	let autoGrantedSpells = $state<SpellIndexEntry[]>([]);
	let schoolSelections = $state<SchoolSelectionGroup[]>([]);
	let spellSelections = $state<SpellSelectionGroup[]>([]);
	let selectedSchools = $state<Map<string, string[]>>(new Map());
	let selectedSpells = $state<Map<string, string[]>>(new Map());
	let confirmedSchools = $state<Set<string>>(new Set());

	// The player's chosen "keep and convert a spell" exceptions, per picker group.
	// The restriction, exception picker, and removal set are all pure computations
	// derived below, so they never form an effect read/write cycle.
	let selectedExceptions = $state<Map<string, string[]>>(new Map());

	// Load spell index
	buildSpellIndex()
		.then((index) => {
			resolvedSpellIndex = index;
		})
		.catch((err) => {
			console.warn('Nimble | Failed to load spell index:', err);
		});

	const ownedFeatureUuids = $derived(
		new Set(
			(getDocument().items ?? [])
				.filter((item) => item.type === 'feature')
				.flatMap((item) => {
					const compendiumSource = item._stats?.compendiumSource;
					return typeof compendiumSource === 'string' && compendiumSource.length > 0
						? [compendiumSource]
						: [];
				}),
		),
	);

	// Load class features when dialog opens, and re-run when a subclass is selected.
	// Reading selectedSubclass synchronously ensures Svelte tracks it as a dependency.
	$effect(() => {
		const currentSelectedSubclass = selectedSubclass;

		if (!characterClass) {
			featuresLoading = false;
			return;
		}

		featuresLoading = true;
		Promise.all([buildClassFeatureIndex(), buildSubclassFeatureIndex()])
			.then(async ([classIndex, subclassIndex]) => {
				const parentClassIdentifier = characterClass.identifier;
				const rawFeatures = await getClassFeaturesFromIndex(
					classIndex,
					parentClassIdentifier,
					levelingTo,
					{ ownedFeatureUuids, promoteDuplicateSources: true },
					characterClass.system?.groupIdentifiers,
				);

				let subclassGroup: string | undefined;

				if (currentSelectedSubclass) {
					subclassGroup = subclassFeatureGroup(currentSelectedSubclass.name as string);
				} else {
					const existingSubclass = (getDocument().items ?? []).find(
						(item) =>
							item.type === 'subclass' && item.system?.parentClass === parentClassIdentifier,
					);
					if (existingSubclass?.name) {
						subclassGroup = subclassFeatureGroup(existingSubclass.name);
					}
				}

				const subclassFeatures = subclassGroup
					? await getSubclassFeaturesFromIndex(
							subclassIndex,
							parentClassIdentifier,
							subclassGroup,
							levelingTo,
						)
					: [];

				const plan = planSubclassOptions({
					incoming: subclassFeatures,
					owned: featureItems(getDocument()),
					level: levelingTo,
					optionIds: [],
					history: [],
				});

				// Subclass features are resolved separately, so filter already-owned
				// entries here before merging them into the current level grants.
				const filteredAutoGrant = [...rawFeatures.autoGrant, ...plan.autoGrant].filter(
					(feature) => !ownedFeatureUuids.has(feature.uuid ?? ''),
				);

				classFeatures = {
					autoGrant: filteredAutoGrant,
					selectionGroups: rawFeatures.selectionGroups,
					optionFeatures: [...rawFeatures.optionFeatures, ...plan.optionFeatures],
				};
				classFeatureIndex = classIndex;
				featuresLoading = false;
			})
			.catch((err) => {
				console.warn('Nimble | Failed to load class features:', err);
				featuresLoading = false;
			});
	});

	// Helper: collect rule arrays from the features being granted this level.
	function collectNewFeatureRules(): RulesArray[] {
		const arrays: RulesArray[] = [];
		if (!classFeatures) return arrays;
		for (const feature of classFeatures.autoGrant) {
			const featureItem = feature as unknown as { system?: { rules?: unknown[] } };
			const rules = (featureItem.system?.rules ?? []) as unknown as RulesArray;
			if (rules.length > 0) arrays.push(rules);
		}
		return arrays;
	}

	// Helper: collect rule arrays from features already on the character.
	function collectExistingFeatureRules(): RulesArray[] {
		const arrays: RulesArray[] = [];
		for (const item of getDocument().items ?? []) {
			if (item.type !== 'feature') continue;
			const rules = (item.system?.rules ?? []) as unknown as RulesArray;
			if (rules.length > 0) arrays.push(rules);
		}
		return arrays;
	}

	// The persistent spell-school restriction, unioned from restrictSpellSchools
	// rules on both new and existing features. Because it is derived (not written
	// in an effect), it re-computes lazily and keeps filtering grants at every
	// future level without any read/write cycle.
	const spellRestriction = $derived.by<SpellRestriction>(() => {
		if (featuresLoading || !classFeatures) {
			return {
				active: false,
				allowedSchools: new Set(),
				exceptionFromSchools: [],
				exceptionCount: 0,
			};
		}
		return collectSpellRestrictions([
			...collectNewFeatureRules(),
			...collectExistingFeatureRules(),
		]);
	});

	// The one-time "keep and convert a spell" picker, offered only when a
	// restriction is applied THIS level (a new feature), so the player isn't
	// re-prompted on later level-ups. The pool is the owned spells from the
	// removed schools — the player keeps one and it is retagged to the new school.
	const exceptionSelections = $derived.by<SpellSelectionGroup[]>(() => {
		if (featuresLoading || !classFeatures) return [];

		const newRestriction = collectSpellRestrictions(collectNewFeatureRules());
		const exceptionSchools = new Set(newRestriction.exceptionFromSchools);
		if (newRestriction.exceptionCount <= 0 || exceptionSchools.size === 0) return [];

		const ownedSpellItems = (getDocument().items ?? []).filter((i) => i.type === 'spell');
		const availableSpells: SpellIndexEntry[] = [];
		const seen = new Set<string>();
		for (const item of ownedSpellItems) {
			const source = item._stats?.compendiumSource;
			const school = item.system?.school ?? '';
			if (!source || seen.has(source) || !exceptionSchools.has(school)) continue;
			seen.add(source);
			availableSpells.push({
				uuid: source,
				name: item.name ?? '',
				img: item.img ?? 'icons/svg/item-bag.svg',
				school,
				tier: item.system?.tier ?? 0,
				isUtility: false,
				classes: [],
			});
		}

		if (availableSpells.length === 0) return [];
		return [
			{
				ruleId: 'restrict-spell-exception',
				label: localize('NIMBLE.spellGrants.levelUpExceptionHeader'),
				availableSpells,
				count: newRestriction.exceptionCount,
				utilityOnly: false,
				forClass: characterClass?.identifier ?? '',
				source: 'class',
			},
		];
	});

	// Spells to remove: UUID-based removeSpells rules on new features, plus
	// school-based removal from an active restriction (excluding the player's
	// chosen keep-and-convert exceptions). Derived so it stays in sync with the
	// exception picks without an effect.
	const spellsToRemove = $derived.by<SpellRemovalEntry[]>(() => {
		if (featuresLoading || !classFeatures) return [];

		const ownedSpellItems = (getDocument().items ?? []).filter((i) => i.type === 'spell');
		const uuidRemovals = collectSpellRemovals(collectNewFeatureRules(), ownedSpellItems);

		const keepUuids = new Set<string>();
		for (const uuids of selectedExceptions.values()) {
			for (const uuid of uuids) keepUuids.add(uuid);
		}
		const schoolRemovals = collectSchoolRemovals(
			ownedSpellItems,
			spellRestriction.allowedSchools,
			keepUuids,
		);

		// Merge, de-duplicating by UUID.
		const merged: SpellRemovalEntry[] = [];
		const seen = new Set<string>();
		for (const entry of [...uuidRemovals, ...schoolRemovals]) {
			if (seen.has(entry.uuid)) continue;
			seen.add(entry.uuid);
			merged.push(entry);
		}
		return merged;
	});

	// Process spell grants when class features and spell index are ready
	$effect(() => {
		if (!resolvedSpellIndex || featuresLoading) {
			autoGrantedSpells = [];
			schoolSelections = [];
			spellSelections = [];
			return;
		}

		const classIdentifier = characterClass?.identifier ?? '';
		const items = getDocument().items ?? [];

		// Get already-owned spell UUIDs
		const ownedSpellUuids = new Set<string>();
		for (const item of items) {
			if (item.type !== 'spell') continue;
			const source = item._stats?.compendiumSource;
			if (source) ownedSpellUuids.add(source);
		}

		// Derive known schools from the grantSpells rules on class features (the schools an auto
		// rule lists and the schools the player chose), NOT from owned spells. A
		// background-granted spell doesn't make a school "known".
		const knownSchools = new Set<string>();

		// Collect rules from multiple sources
		const allRulesArrays: RulesArray[] = [];

		// 1. Rules from NEW features being granted at this level
		if (classFeatures) {
			for (const feature of classFeatures.autoGrant) {
				const featureItem = feature as unknown as {
					system?: { rules?: unknown[] };
				};
				const rules = (featureItem.system?.rules ?? []) as unknown as RulesArray;
				if (rules.length > 0) allRulesArrays.push(rules);
				collectKnownSchools(rules, knownSchools, selectedSchools);
			}
		}

		// 2. Rules from EXISTING features already on the character
		for (const item of items) {
			if (item.type !== 'feature') continue;
			const rules = (item.system?.rules ?? []) as unknown as RulesArray;
			const hasGrantSpells = rules.some((r) => r.type === 'grantSpells');
			if (hasGrantSpells) {
				allRulesArrays.push(rules);
				collectKnownSchools(rules, knownSchools, selectedSchools);
			}
		}

		const result = collectSpellGrants(
			allRulesArrays,
			resolvedSpellIndex,
			classIdentifier,
			levelingTo,
			ownedSpellUuids,
			knownSchools,
			spellRestriction.allowedSchools,
		);

		autoGrantedSpells = result.autoGrant;
		schoolSelections = result.schoolSelections;
		spellSelections = result.spellSelections;

		// Clean up school selections for rules that no longer exist
		const validRuleIds = new Set(result.schoolSelections.map((s) => s.ruleId));
		const cleaned = new Map<string, string[]>();
		for (const [ruleId, value] of selectedSchools) {
			if (validRuleIds.has(ruleId)) cleaned.set(ruleId, value);
		}
		if (cleaned.size !== selectedSchools.size) {
			selectedSchools = cleaned;
		}

		// Clean up spell selections for rules that no longer exist
		const validSpellRuleIds = new Set(result.spellSelections.map((s) => s.ruleId));
		const cleanedSpells = new Map<string, string[]>();
		for (const [ruleId, value] of selectedSpells) {
			if (validSpellRuleIds.has(ruleId)) cleanedSpells.set(ruleId, value);
		}
		if (cleanedSpells.size !== selectedSpells.size) {
			selectedSpells = cleanedSpells;
		}
	});

	// Get all spell UUIDs that should be granted (auto + school selections + spell selections)
	function getGrantedSpellUuids(): string[] {
		const uuids: string[] = autoGrantedSpells.map((s) => s.uuid);
		const seen = new Set(uuids);

		if (resolvedSpellIndex) {
			for (const group of schoolSelections) {
				const schools = selectedSchools.get(group.ruleId);
				if (!schools || schools.length === 0) continue;

				const spells = getSpellsFromIndex(resolvedSpellIndex, schools, group.tiers, {
					utilityOnly: group.utilityOnly,
					forClass: group.forClass,
				});

				for (const spell of spells) {
					if (!seen.has(spell.uuid)) {
						seen.add(spell.uuid);
						uuids.push(spell.uuid);
					}
				}
			}
		}

		for (const spellUuids of selectedSpells.values()) {
			for (const uuid of spellUuids) {
				if (!seen.has(uuid)) {
					seen.add(uuid);
					uuids.push(uuid);
				}
			}
		}

		return uuids;
	}

	// Derived completion checks
	/** The pool members an option can still offer: not on the hero, not picked by another option. */
	function offerableCount(featureUuid: string, groups: string[]): number {
		if (!classFeatureIndex) return Number.POSITIVE_INFINITY;
		const replaced = replacedOption(
			{ selectionGroups: groups },
			featureGroupReplacementsOf(getDocument() as { rules?: unknown }),
		).selectionGroups;
		const elsewhere = new Set(
			[...selectedOptionSubItems]
				.filter(([other]) => other !== featureUuid)
				.flatMap(([, uuids]) => uuids),
		);
		return collectOptionPoolCandidates(
			classFeatureIndex,
			characterClass?.identifier ?? '',
			replaced,
		).filter((uuid) => !ownedFeatureUuids.has(uuid) && !elsewhere.has(uuid)).length;
	}

	const classFeaturesComplete = $derived.by(() => {
		if (featuresLoading) return false;
		if (!classFeatures) return true;

		for (const [groupName, group] of classFeatures.selectionGroups) {
			const picks = selectedClassFeatures.get(groupName);
			if (!picks || picks.length < group.selectionCount) {
				return false;
			}
		}

		for (const feature of classFeatures.optionFeatures) {
			const selectedOptionId = selectedFeatureOptions.get(feature.uuid ?? '');
			if (!selectedOptionId) return false;
			const selectedOption = (feature.system.levelUpOptions ?? [])
				.filter((o) => isLevelUpOptionApplicable(o, levelingTo))
				.find((o) => o.id === selectedOptionId);
			if ((selectedOption?.selectionGroups?.length ?? 0) > 0) {
				// A pick with nothing left to offer does not hold the level up back.
				const required = Math.min(
					selectedOption?.selectionCount ?? 1,
					offerableCount(feature.uuid ?? '', selectedOption?.selectionGroups ?? []),
				);
				const picks = selectedOptionSubItems.get(feature.uuid ?? '') ?? [];
				if (picks.length < required) return false;
			}
		}

		return true;
	});

	const spellSelectionsComplete = $derived.by(() => {
		for (const group of schoolSelections) {
			const selected = selectedSchools.get(group.ruleId) ?? [];
			if (selected.length < group.count) return false;
			if (!confirmedSchools.has(group.ruleId)) return false;
		}
		for (const group of spellSelections) {
			const selected = selectedSpells.get(group.ruleId) ?? [];
			if (selected.length < group.count) return false;
		}
		for (const group of exceptionSelections) {
			const selected = selectedExceptions.get(group.ruleId) ?? [];
			if (selected.length < group.count) return false;
		}
		return true;
	});

	const skillPointChangesAssigned = $derived.by(() => {
		return (
			Object.values(skillPointChanges).reduce<number>((acc, change) => acc + (change ?? 0), 0) === 1
		);
	});

	// Reset skills when ability score selection changes
	$effect(() => {
		if (!lastSelectedAbilityScores) {
			lastSelectedAbilityScores = selectedAbilityScores;
			return;
		}

		const hasChangedAbilityScore = Array.isArray(selectedAbilityScores)
			? JSON.stringify(lastSelectedAbilityScores) !== JSON.stringify(selectedAbilityScores)
			: lastSelectedAbilityScores !== selectedAbilityScores;

		if (hasChangedAbilityScore) {
			skillPointChanges = generateBlankSkillSet();
			lastSelectedAbilityScores = selectedAbilityScores;
		}
	});

	const isComplete = $derived.by(() => {
		const overMax = skillPointsOverMax;

		const abilityScoreComplete =
			(Array.isArray(selectedAbilityScores)
				? selectedAbilityScores?.length === 2
				: selectedAbilityScores) || !hasStatIncrease;

		return (
			abilityScoreComplete &&
			skillPointChangesAssigned &&
			!overMax &&
			(selectedSubclass || !hasSubclassSelection) &&
			(selectedEpicBoon || !hasEpicBoonSelection) &&
			classFeaturesComplete &&
			spellSelectionsComplete
		);
	});

	function computeGrantedOptionItems(): string[] {
		if (!classFeatures) return [];
		const result: string[] = [];
		for (const feature of classFeatures.optionFeatures) {
			const selectedOptionId = selectedFeatureOptions.get(feature.uuid ?? '');
			if (!selectedOptionId) continue;
			const option = (feature.system.levelUpOptions ?? [])
				.filter((o) => isLevelUpOptionApplicable(o, levelingTo))
				.find((o) => o.id === selectedOptionId);
			if (!option) continue;
			// Grant the parent "header" feature itself (e.g. "Savage Arsenal") alongside the
			// chosen option, so it appears on the sheet as the container for the pick. Option
			// features reappear at every eligible level (4, 6, 8…), so only grant the parent the
			// first time — otherwise leveling up repeatedly would stack duplicate parent items.
			if (!ownedFeatureUuids.has(feature.uuid ?? '')) {
				result.push(feature.uuid ?? '');
			}
			if (option.selectionGroups?.length) {
				const subItemUuids = selectedOptionSubItems.get(feature.uuid ?? '') ?? [];
				result.push(...subItemUuids);
			} else {
				for (const rule of option.rules) {
					if (rule.type === 'grantItem' && rule.uuid) result.push(rule.uuid as string);
				}
			}
		}
		return result;
	}

	// Build the list of chosen exception spells to retain and retag to the new
	// school. Each converts to the restriction's first allowed school (e.g. fire).
	function computeConvertedSpells(): ConvertedSpell[] {
		const toSchool = [...spellRestriction.allowedSchools][0];
		if (!toSchool) return [];

		const converted: ConvertedSpell[] = [];
		const seen = new Set<string>();
		for (const uuids of selectedExceptions.values()) {
			for (const uuid of uuids) {
				if (seen.has(uuid)) continue;
				seen.add(uuid);
				converted.push({ uuid, toSchool, toDamageType: schoolToDamageType(toSchool) });
			}
		}
		return converted;
	}

	// Actions
	function submit() {
		const convertedSpells = computeConvertedSpells();
		const convertedUuids = new Set(convertedSpells.map((c) => c.uuid));
		getDialog().submit({
			selectedAbilityScore: selectedAbilityScores,
			selectedSubclass,
			selectedEpicBoon,
			skillPointChanges,
			takeAverageHp: hitPointRollSelection === 'average',
			classFeatures: classFeatures
				? {
						autoGrant: classFeatures.autoGrant.map((f) => f.uuid),
						selected: selectedClassFeatures,
						grantedOptionItems: computeGrantedOptionItems(),
					}
				: undefined,
			releasedFeatures: featuresToRelease(),
			spellUuids: getGrantedSpellUuids(),
			schoolChoices: new Map(
				schoolSelections.flatMap((group) => {
					const schools = selectedSchools.get(group.ruleId) ?? [];
					return schools.length > 0 ? [[group.ruleId, schools] as const] : [];
				}),
			),
			// A converted spell is kept and retagged, never removed — guard against a
			// stale removal entry deleting the spell we mean to retain.
			removedSpellUuids: spellsToRemove
				.map((s) => s.uuid)
				.filter((uuid) => !convertedUuids.has(uuid)),
			convertedSpells,
		});
	}

	// The HP roll comes only at submit, so a cost formula reads the max HP with the Take Average gain.
	const actorAfterLevelUp: FormulaActor = $derived(
		actorWithMaxHpGain(getDocument(), averageHpGainOf(getDocument())),
	);

	/** The options that pay in place of the spell's cost, from the new or owned feature that names the spell. */
	function onlyCostOptionsOf(uuid: string): OnlyCostOption[] {
		const holders = [...(classFeatures?.autoGrant ?? []), ...featureItems(getDocument())];
		return onlyCostOptionsOfNamedGrant<OnlyCostOption>(holders as never, uuid);
	}

	function featureItems(document: LevelUpDocument): LevelUpItem[] {
		return (document.items ?? []).filter((item) => item.type === 'feature');
	}

	function featuresToRelease(): ReleasedPick[] {
		if (!classFeatures) return [];
		const document = getDocument();
		return planSubclassOptions({
			incoming: classFeatures.optionFeatures,
			owned: featureItems(document),
			level: levelingTo,
			optionIds: [...selectedFeatureOptions.values()],
			history: document.system?.levelUpHistory ?? [],
		}).release;
	}

	function getSubmitButtonTooltip() {
		if (!isComplete) {
			if (skillPointsOverMax) {
				return levelUpDialog.skillPointsOverMax;
			} else {
				return levelUpDialog.completeAllSelections;
			}
		}

		return '';
	}

	function getSubmitButtonAriaLabel() {
		if (!isComplete) {
			if (skillPointsOverMax) {
				return levelUpDialog.skillPointsOverMaxTooltip;
			} else {
				return levelUpDialog.completeAllSelectionsTooltip;
			}
		}

		return forms.submit;
	}

	return {
		boons,
		get characterClass() {
			return characterClass;
		},
		get levelingTo() {
			return levelingTo;
		},
		get subclasses() {
			return subclasses;
		},
		get hasSubclassSelection() {
			return hasSubclassSelection;
		},
		get epicBoons() {
			return epicBoons;
		},
		get hasEpicBoonSelection() {
			return hasEpicBoonSelection;
		},
		get classFeatureIndex() {
			return classFeatureIndex;
		},
		get classFeatures() {
			return classFeatures;
		},
		get featuresLoading() {
			return featuresLoading;
		},
		get autoGrantedSpells() {
			return autoGrantedSpells;
		},
		onlyCostOptionsOf,
		get actorAfterLevelUp() {
			return actorAfterLevelUp;
		},
		get spellsToRemove() {
			return spellsToRemove;
		},
		get exceptionSelections() {
			return exceptionSelections;
		},
		get selectedExceptions() {
			return selectedExceptions;
		},
		set selectedExceptions(v: Map<string, string[]>) {
			selectedExceptions = v;
		},
		get schoolSelections() {
			return schoolSelections;
		},
		get spellSelections() {
			return spellSelections;
		},
		get resolvedSpellIndex() {
			return resolvedSpellIndex;
		},
		get selectedSchools() {
			return selectedSchools;
		},
		set selectedSchools(v: Map<string, string[]>) {
			selectedSchools = v;
		},
		get selectedSpells() {
			return selectedSpells;
		},
		set selectedSpells(v: Map<string, string[]>) {
			selectedSpells = v;
		},
		get confirmedSchools() {
			return confirmedSchools;
		},
		set confirmedSchools(v: Set<string>) {
			confirmedSchools = v;
		},
		get isComplete() {
			return isComplete;
		},
		get chooseBoon() {
			return chooseBoon;
		},
		set chooseBoon(v: boolean) {
			chooseBoon = v;
		},
		get hitPointRollSelection() {
			return hitPointRollSelection;
		},
		set hitPointRollSelection(v: string) {
			hitPointRollSelection = v;
		},
		get selectedAbilityScores() {
			return selectedAbilityScores;
		},
		set selectedAbilityScores(v: string[] | string | null) {
			selectedAbilityScores = v;
		},
		get selectedBoon() {
			return selectedBoon;
		},
		set selectedBoon(v: string | null) {
			selectedBoon = v;
		},
		get selectedSubclass() {
			return selectedSubclass;
		},
		set selectedSubclass(v: ExpandableDocumentItem | null) {
			selectedSubclass = v;
		},
		get selectedEpicBoon() {
			return selectedEpicBoon;
		},
		set selectedEpicBoon(v: ExpandableDocumentItem | null) {
			selectedEpicBoon = v;
		},
		get skillPointChanges() {
			return skillPointChanges;
		},
		set skillPointChanges(v: Record<string, number | null>) {
			skillPointChanges = v;
		},
		get hasStatIncrease() {
			return hasStatIncrease;
		},
		set hasStatIncrease(v: boolean) {
			hasStatIncrease = v;
		},
		get skillPointsOverMax() {
			return skillPointsOverMax;
		},
		set skillPointsOverMax(v: boolean) {
			skillPointsOverMax = v;
		},
		get selectedClassFeatures() {
			return selectedClassFeatures;
		},
		set selectedClassFeatures(v: Map<string, NimbleFeatureItem[]>) {
			selectedClassFeatures = v;
		},
		get selectedFeatureOptions() {
			return selectedFeatureOptions;
		},
		set selectedFeatureOptions(v: Map<string, string>) {
			selectedFeatureOptions = v;
		},
		get selectedOptionSubItems() {
			return selectedOptionSubItems;
		},
		set selectedOptionSubItems(v: Map<string, string[]>) {
			selectedOptionSubItems = v;
		},
		get ownedFeatureUuids() {
			return ownedFeatureUuids;
		},
		submit,
		getSubmitButtonTooltip,
		getSubmitButtonAriaLabel,
	};
}
