import type { AbilityKeyType } from '#types/abilityKey.js';
import type { SkillKeyType } from '#types/skillKey.js';
import type { ChatReactionId } from '#utils/heroicActions/reactions.js';
import type { SheetIntent } from '../shared/sheetIntent.ts';
import type { HeroDetail } from './heroBioTab.ts';
import type { SpellsBy } from './heroSource.ts';
/** The flags of the character that the Settings tab sets. */
export type HeroSettingsFlag =
	| 'actorImageXOffset'
	| 'actorImageYOffset'
	| 'actorImageScale'
	| 'automaticallyExecuteAvailableMacros'
	| 'trackInventorySlots'
	| 'includeCurrencyBulk'
	| 'showPassiveSkillScores';

/** The system fields that the Settings tab sets. */
export type HeroSettingsField =
	| 'bonusSlots'
	| 'woundsBonus'
	| 'highestUnlockedSpellTier'
	| 'initiativeBonuses';

/** The configure windows that the character sheet opens. */
export type HeroConfigureTarget =
	| 'hitPoints'
	| 'hitDice'
	| 'mana'
	| 'movement'
	| 'metadata'
	| 'abilities'
	| 'saves'
	| 'skills'
	| 'damageDefenses'
	| 'languages'
	| 'armorProficiencies'
	| 'weaponProficiencies';

/**
 * Something that the character sheet asks Foundry to do. The views hold these as plain data;
 * `perform` is the only place that acts on them.
 */
/** The sheet has no row for the combined Interpose and Defend. */
export type SheetReactionId = Exclude<ChatReactionId, 'interposeAndDefend'>;

export type HeroIntent =
	| SheetIntent<HeroSettingsFlag>
	| { kind: 'setWounds'; value: number }
	| { kind: 'setMana'; value: number }
	| { kind: 'setHitDice'; value: number }
	| { kind: 'rollHitDice' }
	| { kind: 'editHitDice' }
	| { kind: 'rollPoolCharge'; poolId: string; label: string }
	| { kind: 'rollIntoDicePool'; poolId: string; label: string }
	| { kind: 'setDiceFaces'; poolId: string; faces: number[] }
	| { kind: 'configure'; target: HeroConfigureTarget }
	| { kind: 'levelUp' }
	| { kind: 'revertLevelUp' }
	| { kind: 'correctLevels' }
	| { kind: 'rest'; restType: 'field' | 'safe' }
	| { kind: 'rollInitiative' }
	| { kind: 'setActions'; value: number }
	| { kind: 'addAction' }
	| { kind: 'endTurn' }
	| { kind: 'rollAbilityCheck'; ability: AbilityKeyType }
	| { kind: 'rollSkill'; skill: SkillKeyType }
	| { kind: 'createItem'; itemType: 'spell' | 'object' | 'feature' }
	| { kind: 'toggleEquip'; itemId: string }
	| { kind: 'setQuantity'; itemId: string; value: number; party?: boolean }
	| { kind: 'storeIn'; itemId: string; containerId: string }
	| {
			kind: 'transferObject';
			itemId: string;
			source: 'actor' | 'party';
			sourceActorId: string;
			destination: { kind: 'party' } | { kind: 'actor'; actorId: string };
	  }
	| { kind: 'setPartyCurrency'; coin: string; value: number }
	| {
			kind: 'giveCurrency';
			source: 'actor' | 'party';
			sourceActorId: string;
			destination: { kind: 'party' } | { kind: 'actor'; actorId: string };
	  }
	| { kind: 'setDetail'; detail: HeroDetail; value: string }
	| { kind: 'setField'; field: HeroSettingsField; value: number | string | boolean | null }
	| { kind: 'setInspiration'; value: boolean }
	| { kind: 'dropItem'; data: Record<string, unknown>; containerId: string | null }
	| { kind: 'createCompanion' }
	| { kind: 'chooseCompanion' }
	| { kind: 'linkCompanion'; uuid: string }
	| { kind: 'unlinkCompanion'; uuid: string }
	| { kind: 'openCompanion'; uuid: string }
	| { kind: 'placeCompanion'; uuid: string }
	| { kind: 'removeCompanionToken'; uuid: string }
	| { kind: 'editSummonImage'; identifier: string; current: string }
	| { kind: 'dismissSummon'; summonId: string; name: string }
	| { kind: 'selectSummonTokens'; summonId: string | string[] }
	| {
			kind: 'confirmCompanionUse';
			itemId: string;
			shortfalls: readonly import('#utils/chargePool/types.js').ChargeShortfall[];
	  }
	| { kind: 'useSummonAbility'; itemId: string; summonId: string }
	| { kind: 'beginSummon'; itemId: string }
	| { kind: 'repeatSummon'; itemId: string }
	| { kind: 'chooseBeastSize'; itemId: string }
	| { kind: 'commandMinions'; identifier: string; attack: string; tokenId: string }
	| { kind: 'placePendingSummon'; summonId: string }
	| { kind: 'placeSummon'; summonId: string }
	| { kind: 'useNearbyOffer'; offerId: string }
	| { kind: 'chooseOfferUser'; offerId: string; itemUuid: string; name: string }
	| { kind: 'exportPdf' }
	| { kind: 'exportJson' }
	| { kind: 'setSpellsBy'; value: SpellsBy }
	| { kind: 'unarmedStrike' }
	| { kind: 'move' }
	| { kind: 'assess'; option: string; skill: SkillKeyType }
	| { kind: 'reaction'; reaction: SheetReactionId }
	| { kind: 'opportunityAttack'; weaponId: string | null }
	| { kind: 'spendDice'; itemId: string; ruleId: string; poolId: string; indices: number[] };

export type HeroPerform = (intent: HeroIntent) => void | Promise<void>;
