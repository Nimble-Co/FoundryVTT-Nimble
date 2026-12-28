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
import localize from '#utils/localize.js';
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
import { multiclassingEnabled } from '../../settings/multiclassSettings.js';

import type { SchoolSelectionGroup, SpellSelectionGroup } from './characterCreation/types.js';
import { EPIC_BOON_LEVEL, SUBCLASS_LEVEL } from './const/levelUpConstants.ts';
import { collectKnownSchools, collectSpellGrants, type RulesArray } from './spellGrantUtils.ts';

/** Structural type for what the factory accesses on a class item */
interface ClassItemShape {
	name?: string;
	identifier: string;
	ASI?: Record<string, number>;
	system?: {
		classLevel?: number;
		hitDieSize?: number;
		identifier?: string;
		keyAbilityScores?: string[];
		abilityScoreData?: Record<string, { statIncreaseType?: string }>;
		groupIdentifiers?: string[];
	};
}

interface LevelUpClassOption {
	key: string;
	kind: 'owned' | 'new';
	identifier: string;
	name: string;
	uuid?: string;
	classLevel: number;
	hitDieSize: number;
	keyAbilityScores: string[];
	abilityScoreData: Record<string, { statIncreaseType?: string }>;
	groupIdentifiers: string[];
	ASI?: Record<string, number>;
}

function classIdentifierOf(document: { name?: string; system?: { identifier?: string } }): string {
	if (document.system?.identifier) return document.system.identifier;
	const name = document.name ?? '';
	const slugify = (name as { slugify?: (options: { strict: boolean }) => string }).slugify;
	return slugify ? slugify.call(name, { strict: true }) : name;
}

function ownedClassOptions(actor: LevelUpDocument): LevelUpClassOption[] {
	return Object.values(actor.classes ?? {})
		.filter((entry): entry is ClassItemShape => Boolean(entry))
		.map((entry) => ({
			key: `owned:${entry.identifier}`,
			kind: 'owned' as const,
			identifier: entry.identifier,
			name: entry.name ?? entry.identifier,
			classLevel: entry.system?.classLevel ?? 1,
			hitDieSize: entry.system?.hitDieSize ?? 6,
			keyAbilityScores: entry.system?.keyAbilityScores ?? [],
			abilityScoreData: entry.system?.abilityScoreData ?? {},
			groupIdentifiers: entry.system?.groupIdentifiers ?? [],
			ASI: entry.ASI,
		}));
}

async function loadNewClassOptions(ownedIdentifiers: Set<string>): Promise<LevelUpClassOption[]> {
	const uuids = getChoicesFromCompendium('class');
	const loaded = await Promise.all(
		uuids.map(async (uuid): Promise<LevelUpClassOption | null> => {
			const document = await fromUuid(uuid as `Item.${string}`);
			if (!document) return null;
			const item = document as {
				name?: string;
				uuid?: string;
				system?: ClassItemShape['system'];
			};
			const identifier = classIdentifierOf(item);
			if (!identifier || ownedIdentifiers.has(identifier)) return null;
			return {
				key: `new:${uuid}`,
				kind: 'new',
				identifier,
				name: item.name ?? identifier,
				uuid,
				classLevel: 0,
				hitDieSize: item.system?.hitDieSize ?? 6,
				keyAbilityScores: item.system?.keyAbilityScores ?? [],
				abilityScoreData: item.system?.abilityScoreData ?? {},
				groupIdentifiers: item.system?.groupIdentifiers ?? [],
			};
		}),
	);

	const seen = new Set<string>();
	return loaded
		.filter((option): option is LevelUpClassOption => option !== null)
		.filter((option) => {
			if (seen.has(option.identifier)) return false;
			seen.add(option.identifier);
			return true;
		})
		.sort((left, right) => left.name.localeCompare(right.name));
}

/** A sheet item reduced to the fields level-up reads. */
interface LevelUpItem extends ChoiceFeature {
	type: string;
	name?: string;
	system?: ChoiceFeature['system'] & {
		rules?: Array<{ type: string; [key: string]: unknown }>;
		school?: string;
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
	const multiclass = multiclassingEnabled();

	const boons = getChoicesFromCompendium('boon');

	const initialClassOptions = multiclass ? ownedClassOptions(getDocument()) : [];
	let classOptions = $state<LevelUpClassOption[]>(initialClassOptions);
	let classesLoading = $state(multiclass);
	let selectedClassKey = $state('');

	if (multiclass) {
		const ownedIdentifiers = new Set(initialClassOptions.map((option) => option.identifier));
		loadNewClassOptions(ownedIdentifiers)
			.then((options) => {
				classOptions = [...classOptions, ...options];
				classesLoading = false;
			})
			.catch((error) => {
				console.warn('Nimble | Failed to load classes:', error);
				classesLoading = false;
			});
	}

	const selectedClassOption = $derived(
		classOptions.find((option) => option.key === selectedClassKey) ?? null,
	);

	// Derived character info. With multiclassing off this is the hero's class, as before.
	const firstClass = $derived(
		getDocument()?.classes
			? (Object.values(getDocument().classes)[0] as ClassItemShape | undefined)
			: undefined,
	);
	const characterClass = $derived(
		multiclass
			? selectedClassOption
				? {
						identifier: selectedClassOption.identifier,
						name: selectedClassOption.name,
						ASI: selectedClassOption.ASI ?? {},
						system: {
							classLevel: selectedClassOption.classLevel,
							hitDieSize: selectedClassOption.hitDieSize,
							keyAbilityScores: selectedClassOption.keyAbilityScores,
							abilityScoreData: selectedClassOption.abilityScoreData,
							groupIdentifiers: selectedClassOption.groupIdentifiers,
						},
					}
				: undefined
			: firstClass,
	);
	const level = $derived(characterClass?.system?.classLevel ?? (multiclass ? 0 : 1));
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
	let featuresLoading = $state(!multiclass);
	let featureRequest = 0;
	let appliedClassKey = '';

	// Spell grants state
	let resolvedSpellIndex = $state<SpellIndex | null>(null);
	let autoGrantedSpells = $state<SpellIndexEntry[]>([]);
	let schoolSelections = $state<SchoolSelectionGroup[]>([]);
	let spellSelections = $state<SpellSelectionGroup[]>([]);
	let selectedSchools = $state<Map<string, string[]>>(new Map());
	let selectedSpells = $state<Map<string, string[]>>(new Map());
	let confirmedSchools = $state<Set<string>>(new Set());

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
		if (!multiclass) return;
		const key = selectedClassKey;
		if (key === appliedClassKey) return;
		const previous = appliedClassKey;
		appliedClassKey = key;
		if (!previous) return;

		selectedSubclass = null;
		selectedEpicBoon = null;
		selectedAbilityScores = null;
		selectedBoon = null;
		chooseBoon = false;
		selectedClassFeatures = new Map();
		selectedFeatureOptions = new Map();
		selectedOptionSubItems = new Map();
		selectedSchools = new Map();
		selectedSpells = new Map();
		confirmedSchools = new Set();
	});

	$effect(() => {
		const request = ++featureRequest;
		const currentSelectedSubclass = selectedSubclass;

		if (!characterClass) {
			featuresLoading = false;
			classFeatures = null;
			return;
		}

		featuresLoading = true;
		const parentClassIdentifier = characterClass.identifier;
		const featuresForLevel = levelingTo;
		Promise.all([buildClassFeatureIndex(), buildSubclassFeatureIndex()])
			.then(async ([classIndex, subclassIndex]) => {
				if (request !== featureRequest) return;
				const rawFeatures = await getClassFeaturesFromIndex(
					classIndex,
					parentClassIdentifier,
					featuresForLevel,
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
							featuresForLevel,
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

				if (request !== featureRequest) return;
				classFeatures = {
					autoGrant: filteredAutoGrant,
					selectionGroups: rawFeatures.selectionGroups,
					optionFeatures: [...rawFeatures.optionFeatures, ...plan.optionFeatures],
				};
				classFeatureIndex = classIndex;
				featuresLoading = false;
			})
			.catch((err) => {
				if (request !== featureRequest) return;
				console.warn('Nimble | Failed to load class features:', err);
				featuresLoading = false;
			});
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

		const classChosen = !multiclass || Boolean(selectedClassKey);

		return (
			classChosen &&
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

	// Actions
	function submit() {
		getDialog().submit({
			...(multiclass && selectedClassOption
				? {
						classChoice: {
							kind: selectedClassOption.kind,
							identifier: selectedClassOption.identifier,
							uuid: selectedClassOption.uuid,
						},
					}
				: {}),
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
			if (multiclass && !selectedClassKey) {
				return localize('NIMBLE.levelUpDialog.chooseAClass');
			}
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
		multiclass,
		get classOptions() {
			return classOptions;
		},
		get classesLoading() {
			return classesLoading;
		},
		get selectedClassKey() {
			return selectedClassKey;
		},
		set selectedClassKey(value: string) {
			selectedClassKey = value;
		},
		get selectedHitDieSize() {
			if (!multiclass) return undefined;
			return selectedClassOption?.hitDieSize ?? null;
		},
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
