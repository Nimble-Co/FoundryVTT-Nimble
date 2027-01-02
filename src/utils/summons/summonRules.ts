import type { Moment } from '../lastsUntil/momentReached.js';

/**
 * How a summoned creature exists on the map.
 *
 * `abstracted` is not an absence of automation: the Beastmaster's companion and the Hexbinder's
 * familiar are published with no HP, no location and no commands, so a summon that has none of
 * those is still a summon this vocabulary has to describe.
 */
export const SUMMON_PRESENCES = ['token', 'anchored', 'abstracted', 'none', 'optional'] as const;

/**
 * How the feature says the creature is brought in.
 *
 * `action` spends actions and can happen in combat. `rest` happens while resting.
 * `narrative` is outside the action economy: the player picks the moment, and a use
 * during combat is the table's call. `permanent` is with the hero once chosen.
 * Null means the feature does not say.
 */
export const SUMMON_BROUGHT_IN = ['action', 'rest', 'narrative', 'permanent'] as const;

/**
 * Who drives the creature. Published rules set this separately for in and out of combat:
 * Sidekicks and Adventuring Companions both hand over to the GM once combat ends.
 */
export const SUMMON_CONTROLLERS = ['summoner', 'anyHero', 'gm'] as const;

/** When the creature acts. Adventuring Companions let any hero place their action in the round. */
export const SUMMON_TURN_TIMINGS = ['summonerTurn', 'ownTurn', 'controllerChoice'] as const;

/** What happens on a summon that would exceed the cap. */
export const SUMMON_AT_CAP = ['ask', 'replaceOldest', 'block'] as const;

/** Not every summon is friendly: the Chaos table's Summon Aetherlings are hostile to the caster. */
export const SUMMON_DISPOSITIONS = ['friendly', 'neutral', 'hostile'] as const;

/** Whether the summon survives the summoner leaving the scene it stands on. */
export const SUMMON_SCENE_CHANGES = ['persist', 'end'] as const;

/** What the creature does on a turn it is given no command. */
export const SUMMON_UNCOMMANDED = ['doNothing', 'gmDecides'] as const;

export const SUMMON_COMMAND_MODES = ['group', 'individual'] as const;
export type SummonCommandMode = (typeof SUMMON_COMMAND_MODES)[number];
export type SummonPresence = (typeof SUMMON_PRESENCES)[number];
export type SummonBroughtIn = (typeof SUMMON_BROUGHT_IN)[number];
export type SummonController = (typeof SUMMON_CONTROLLERS)[number];
export type SummonTurnTiming = (typeof SUMMON_TURN_TIMINGS)[number];
export type SummonAtCap = (typeof SUMMON_AT_CAP)[number];
export type SummonDisposition = (typeof SUMMON_DISPOSITIONS)[number];
export type SummonSceneChange = (typeof SUMMON_SCENE_CHANGES)[number];
export type SummonUncommanded = (typeof SUMMON_UNCOMMANDED)[number];

/**
 * The rules one summoning feature states about its creature.
 *
 * Every choice but `atCap` starts unset, because no published rule gives a default for any of
 * them: summoning has no general rule in Nimble, and the three rules that do cover creatures
 * fighting alongside heroes (Minions, Sidekicks, Adventuring Companions) disagree with each other
 * on all of it. An unset field is a question for the GM, not a zero. `commandCost` in particular
 * must stay unset rather than fall back to 1: an Adventuring Companion costs its party nothing to
 * act, and a cost of 0 is a deliberate answer that reads differently from no answer. `statedEnd`
 * starts blank, because empty means the feature gave no duration the clock cannot count.
 */
export interface SummonRules {
	presence: SummonPresence | null;
	/** When the feature says the creature enters play. Null when it does not say. */
	broughtIn: SummonBroughtIn | null;
	/**
	 * A duration the clock cannot count, in the feature's own words ("1 night").
	 * Empty when an end condition already says it, or when the feature states none.
	 */
	statedEnd: string;
	controlInCombat: SummonController | null;
	controlOutOfCombat: SummonController | null;
	turnTiming: SummonTurnTiming | null;
	deathSummonUuid?: string;
	deathSummonCount?: string;
	deathSummonRange?: number | null;
	attackDicePerUpcast?: number | null;
	commandMode?: SummonCommandMode | null;
	commandCost: number | null;
	commandsPerTurn: number | null;
	actionsPerTurn: number | null;
	disposition: SummonDisposition | null;
	onSceneChange: SummonSceneChange | null;
	whenUncommanded: SummonUncommanded | null;
	maxActive: string;
	usePools?: SummonUsePoolRule[];
	atCap: SummonAtCap;
	endConditions: Moment[];
}

/** One summoning feature the creature's summoner holds, as published for the sheet to read. */
export interface SummonDefinition {
	/** The rule's identifier, so a cast can be matched back to the feature that defined it. */
	identifier: string;
	/** The name of the item or effect that carries the rule. */
	source: string;
	/** The embedded item that carries the rule, so the Companions row can use it. */
	sourceId: string;
	/** The portrait of that item. Empty when the item has none. */
	sourceImg: string;
	/** The uuid of the creature to summon. Empty until the feature names one. */
	creatureUuid: string;
	/** `maxActive` resolved against the summoner, or null when the feature sets no cap. */
	resolvedMax: number | null;
	rules: SummonRules;
}

export interface SummonUsePoolRule {
	unit?: 'heal' | 'attack' | 'use';
	identifier: string;
	max: string;
	dismissWhenEmpty: boolean;
}

/** Accumulator path on `actor.system` holding every summon this creature can make. */
export const SUMMONS_PATH = 'summons';
