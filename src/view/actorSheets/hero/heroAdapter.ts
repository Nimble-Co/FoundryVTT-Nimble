import { createSubscriber } from 'svelte/reactivity';
import type { NimbleCharacter } from '#documents/actor/character.js';
import {
	getCombatantAdditionalActions,
	getCombatantBaseActions,
	getCombatantPendingActionDelta,
	isCombatantDying,
} from '#documents/combat/combatantSystem.js';
import { SYSTEM_ID, systemHookName } from '#system';
import { type ArmoredActor, actorArmorType } from '#utils/actor/actorArmorType.js';
import { getActorDyingActionLimit, getActorMaxActionBonus } from '#utils/actor/actorHealthState.js';
import {
	type ActorTransformEffect,
	isOffActorTransform,
} from '#utils/actorTransformation/currentActorTransform.js';
import { getPools as getChargePools } from '#utils/chargePool/chargePoolSync.js';
import { registerCombatStateHooks } from '#utils/combat/combatState.js';
import { getActiveCombatant } from '#utils/combat/combatTurnSync.js';
import { initiativeRollLock } from '#utils/combat/initiativeRollLock.js';
import collectNearbyOffers from '#utils/companions/collectNearbyOffers.js';
import resolveCompanions from '#utils/companions/resolveCompanions.js';
import { getUnarmedDamageFormula } from '#utils/damage/attackUtils.js';
import { getPools as getDicePools } from '#utils/dicePool/dicePoolSync.js';
import getLanguageName from '#utils/documents/getLanguageName.js';
import { userItemName } from '#utils/documents/userItemName.js';
import type { CannotUseEntry } from '#utils/heroicActions/cannotUse.js';
import {
	getHeroicReactionAvailability,
	HEROIC_REACTIONS,
} from '#utils/incomingReactions/heroicActions.js';
import localize from '#utils/localize.js';
import type { TransferItem } from '#utils/partyInventory/planItemTransfer.ts';
import resolveActiveSummons from '#utils/summons/resolveActiveSummons.js';
import { getTargetedTokens, getTargetName } from '#utils/tokens/targeting.js';
import prepareActorConditions from '#view/dataPreparationHelpers/prepareActorConditions.js';
import { readPartyInventory } from '../../../documents/actor/partyInventoryHolder.js';
import { PARTY_INVENTORY_HOOK } from '../../../settings/partyInventorySetting.js';
import { localizeAll } from '../shared/configLabels.ts';
import {
	conditionLike,
	EFFECT_HOOKS,
	type EffectDocument,
	effectLike,
	itemLike,
	registerRedrawHooks,
} from '../shared/documentLikes.ts';
import { portraitFlags } from '../shared/portrait.ts';
import { sheetActorTransform } from '../shared/sheetActorTransform.ts';
import type { ItemLike } from '../shared/sheetSource.ts';
import { watchNearbyOffers } from '../shared/watchNearbyOffers.ts';
import { baseMaxActions, combatantOf, mayAddAction } from './heroActions.ts';
import { heroItemStates } from './heroItemState.ts';
import type {
	HeroActorLike,
	HeroCombatState,
	HeroSheetContext,
	HeroSource,
	RolledValue,
} from './heroSource.ts';

import { minionCommands } from './minionCommands.ts';

const POOL_HOOKS = [
	systemHookName('dicePool.changed'),
	systemHookName('dicePool.refilled'),
	systemHookName('chargePool.changed'),
	systemHookName('chargePool.recovered'),
	...EFFECT_HOOKS,
	'targetToken',
];

type AnyRecord = Record<string, unknown>;

function rolled<K extends string>(
	entries: Partial<Record<K, { mod?: number; defaultRollMode?: number }>>,
): Record<K, RolledValue> {
	return Object.fromEntries(
		Object.entries<{ mod?: number; defaultRollMode?: number } | undefined>(entries ?? {}).map(
			([key, value]) => [
				key,
				{ mod: value?.mod ?? 0, defaultRollMode: value?.defaultRollMode ?? 0 },
			],
		),
	) as Record<K, RolledValue>;
}

function actorLike(actor: NimbleCharacter): HeroActorLike {
	const source = actor.reactive;
	const system = source.system as unknown as AnyRecord & HeroActorLike['system'];
	const { attributes } = system;
	const flags = (source.flags as AnyRecord)[SYSTEM_ID] as AnyRecord | undefined;
	return {
		id: source.id ?? '',
		name: source.name ?? '',
		ownName: source._source.name,
		img: source.img ?? '',
		form: sheetActorTransform(source, source.system.attributes.movement),
		system: {
			abilities: rolled(system.abilities),
			savingThrows: rolled(system.savingThrows),
			skills: rolled(system.skills),
			attributes: {
				hp: { ...attributes.hp },
				wounds: {
					value: attributes.wounds.value,
					max: attributes.wounds.max,
					bonus: attributes.wounds.bonus ?? 0,
				},
				armor: {
					value: attributes.armor.value,
					type: actorArmorType(source as unknown as ArmoredActor),
				},
				initiative: {
					mod: attributes.initiative.mod ?? 0,
					defaultRollMode: attributes.initiative.defaultRollMode ?? 0,
					bonuses: attributes.initiative.bonuses ?? '',
				},
				movement: { ...attributes.movement },
				sizeCategory: attributes.sizeCategory,
				hitDice: foundry.utils.deepClone(attributes.hitDice ?? {}),
				bonusHitDice: [...(attributes.bonusHitDice ?? [])],
				hitDiceSizeBonus: attributes.hitDiceSizeBonus ?? 0,
				damageResistances: [...(attributes.damageResistances ?? [])],
				damageImmunities: [...(attributes.damageImmunities ?? [])],
				damageVulnerabilities: [...(attributes.damageVulnerabilities ?? [])],
			},
			proficiencies: {
				languages: [...(system.proficiencies.languages ?? [])],
				armor: [...(system.proficiencies.armor ?? [])],
				weapons: [...(system.proficiencies.weapons ?? [])],
			},
			resources: {
				mana: { ...system.resources.mana },
				highestUnlockedSpellTier: system.resources.highestUnlockedSpellTier ?? null,
				inspiration: system.resources.inspiration === true,
			},
			levelUpHistory: [...(system.levelUpHistory ?? [])],
			conditionImmunities: [...(system.conditionImmunities ?? [])],
			cannotUse: [...((system as { cannotUse?: CannotUseEntry[] }).cannotUse ?? [])],
			currency: { ...system.currency },
			inventory: {
				totalSlots: system.inventory.totalSlots ?? 0,
				usedSlots: system.inventory.usedSlots ?? 0,
				bonusSlots: system.inventory.bonusSlots ?? 0,
				containerCapacityUsage: { ...(system.inventory.containerCapacityUsage ?? {}) },
			},
			details: {
				age: system.details.age ?? '',
				height: system.details.height ?? '',
				weight: system.details.weight ?? '',
				gender: system.details.gender ?? '',
				notes: system.details.notes ?? '',
			},
			// The Companions tab lists what the features can summon before anything is placed.
			summons: [...(system.summons ?? [])],
			summonNeeds: [...(system.summonNeeds ?? [])],
		},
		flags: {
			summonImages: flags?.summonImages,
			showPassiveSkillScores: flags?.showPassiveSkillScores === true,
			...portraitFlags(flags),
			spellsBy: flags?.spellsBy === 'school' ? 'school' : 'tier',
			trackInventorySlots: flags?.trackInventorySlots !== false,
			includeCurrencyBulk: flags?.includeCurrencyBulk !== false,
			automaticallyExecuteAvailableMacros: flags?.automaticallyExecuteAvailableMacros !== false,
		},
		companions: resolveCompanions(source as Parameters<typeof resolveCompanions>[0]),
		nearbyOffers: collectNearbyOffers(source as Parameters<typeof collectNearbyOffers>[0]),
		minionCommands: minionCommands(actor),
		activeSummons: resolveActiveSummons(source as Parameters<typeof resolveActiveSummons>[0]),
		items: source.items.map((item) => itemLike(item)),
		// item effects live on their item, so `actor.effects` alone would leave them out
		effects: [...actor.allApplicableEffects()]
			.filter((effect) => !isOffActorTransform(effect as unknown as ActorTransformEffect))
			.map((effect) => effectLike(effect as EffectDocument)),
	};
}

function combatState(actor: NimbleCharacter): HeroCombatState | null {
	const found = combatantOf(actor.id);
	if (!found) return null;
	const { combat, combatant } = found;

	const base = getCombatantBaseActions(combatant);
	const additional = getCombatantAdditionalActions(combatant);
	const bonus = getActorMaxActionBonus(combatant.actor);
	const max = isCombatantDying(combatant)
		? Math.min(baseMaxActions(base, bonus), getActorDyingActionLimit(combatant.actor))
		: baseMaxActions(base, bonus);
	return {
		initiativeRolled: combatant.initiative !== null,
		initiativePending: initiativeRollLock.hasActiveLock(combatant),
		isTurn: combat.started === true && getActiveCombatant(combat)?.actorId === actor.id,
		actions: {
			current: base.current,
			effectiveMax: max + additional,
			pendingDelta: getCombatantPendingActionDelta(combatant),
			mayAdd: mayAddAction(base, additional, bonus),
		},
		reactionsSpent: HEROIC_REACTIONS.filter(
			(key) => !getHeroicReactionAvailability(combatant as Combatant.Implementation, key),
		),
	};
}

function labels(actor: HeroActorLike, ancestryIdentifier: string | null) {
	const config = CONFIG.NIMBLE as unknown as Record<string, Record<string, string>>;
	return {
		conditions: localizeAll(config.conditions ?? {}),
		damageTypes: localizeAll(config.damageTypes ?? {}),
		armorTypes: localizeAll(config.armorTypesPlural ?? {}),
		spellSchools: localizeAll(config.spellSchools ?? {}),
		featureGroups: localizeAll(config.featureGroupHeadings ?? {}),
		languages: Object.fromEntries(
			actor.system.proficiencies.languages.map((key) => [
				key,
				getLanguageName(key, { ancestryIdentifier }),
			]),
		),
	};
}

export interface HeroSourceExtras {
	/** the levels that the Application's audit found with a missed choice */
	missingLevelSelections: () => number[];
	/** the actor has a rule that gives mana only when you roll Initiative */
	manaFromInitiative: () => boolean;
	/** the Bio notes, enriched by the Application (enrichment is async) */
	enrichedNotes: () => string;
	/** the descriptions of the open item rows, enriched by the Application */
	enrichedDescriptions: () => Record<string, string>;
}

function storedItem(item: TransferItem): ItemLike {
	return {
		id: item._id,
		uuid: '',
		name: userItemName(item),
		img: typeof item.img === 'string' ? item.img : '',
		type: 'object',
		system: { ...(item.system ?? {}) },
		rules: [],
	};
}

interface WorldActor {
	id?: string | null;
	name?: string | null;
	type?: string;
	isOwner?: boolean;
	testUserPermission?(user: unknown, permission: string | number): boolean;
}

function worldActors(): WorldActor[] {
	const actors = game.actors as Iterable<WorldActor> | undefined;
	return actors ? [...actors] : [];
}

/** A hero one of the players owns. A character nobody plays is not a place to send objects. */
export function heldByAPlayer(actor: WorldActor): boolean {
	const users = game.users as Iterable<{ isGM?: boolean }> | undefined;
	if (!users) return false;
	const owner =
		(globalThis as { CONST?: { DOCUMENT_OWNERSHIP_LEVELS?: { OWNER?: number } } }).CONST
			?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
	for (const user of users) {
		if (user.isGM) continue;
		if (actor.testUserPermission?.(user, owner)) return true;
	}
	return false;
}

/** The shared inventory, and whether this user may move objects on the open sheet or out of the party inventory. */
function partyOf(actor: NimbleCharacter): HeroSheetContext['party'] {
	const inventory = readPartyInventory();
	const userIsGm = game.user?.isGM === true;
	const actors = worldActors();
	const characters = actors
		.filter(
			(entry) =>
				entry.type === 'character' && entry.id && entry.id !== actor.id && heldByAPlayer(entry),
		)
		.map((entry) => ({ id: entry.id ?? '', name: entry.name ?? '' }))
		.sort((left, right) => left.name.localeCompare(right.name));
	return {
		currency: { ...inventory.currency },
		items: inventory.items.map(storedItem),
		characters,
		canGive: userIsGm || actor.isOwner === true,
		canTake: userIsGm || actor.isOwner === true,
	};
}

/** Builds the plain view-model input of the character sheet from `actor.reactive`. */
export function createHeroSource(actor: NimbleCharacter, extras: HeroSourceExtras) {
	let nearby: ReturnType<typeof collectNearbyOffers> = [];
	const subscribeNearby = createSubscriber((update) =>
		watchNearbyOffers(actor as Parameters<typeof collectNearbyOffers>[0], () => nearby, update),
	);
	const subscribeCombat = createSubscriber(registerCombatStateHooks);
	const subscribePools = createSubscriber((update) => registerRedrawHooks(POOL_HOOKS, update));
	const subscribeParty = createSubscriber((update) =>
		registerRedrawHooks([PARTY_INVENTORY_HOOK, 'createActor', 'deleteActor'], update),
	);

	return (): HeroSource => {
		subscribeCombat();
		subscribePools();
		subscribeParty();
		subscribeNearby();
		const hero = actorLike(actor);
		nearby = hero.nearbyOffers ?? [];
		const rollData = actor.getRollData();
		const formula = (text: string) => Roll.replaceFormulaData(text, rollData, { missing: '0' });
		const context: HeroSheetContext = {
			localize: (key) => localize(key),
			format: (key, data) => localize(key, data),
			combat: combatState(actor),
			manaFromInitiative: extras.manaFromInitiative(),
			missingLevelSelections: extras.missingLevelSelections(),
			enrichedNotes: extras.enrichedNotes(),
			enrichedDescriptions: extras.enrichedDescriptions(),
			labels: labels(hero, actor.ancestry?.identifier ?? null),
			conditions: prepareActorConditions(actor as unknown as Actor.Implementation, {
				includeInactive: true,
			}).map(conditionLike),
			skillAbilities: {
				...(CONFIG.NIMBLE.defaultSkillAbilities as HeroSheetContext['skillAbilities']),
			},
			dicePools: getDicePools(actor as unknown as Actor.Implementation).map((pool) => ({
				...pool,
				faces: [...pool.faces],
			})),
			chargePools: getChargePools(actor as unknown as Actor.Implementation).map((pool) => ({
				...pool,
			})),
			itemState: heroItemStates(actor),
			targets: getTargetedTokens(actor.id ?? '').map((token) => getTargetName(token)),
			unarmedDamage: formula(
				getUnarmedDamageFormula(actor as unknown as Parameters<typeof getUnarmedDamageFormula>[0]),
			),
			formula,
			canEditSummonImage: actor.isOwner === true,
			userIsGm: game.user?.isGM === true,
			party: partyOf(actor),
		};
		return { actor: hero, context };
	};
}
