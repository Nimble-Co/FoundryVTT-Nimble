import type { SkillKeyType } from '#types/skillKey.js';
import { SKILL_KEYS } from '../../config/skillAbilities.js';

/** The Active Effect type that every effect the system creates uses. */
export const NIMBLE_EFFECT_TYPE = 'nimble';

/** An older type that worlds can still hold. It loads with the Nimble model until a migration converts it. */
export const LEGACY_CONDITION_EFFECT_TYPE = 'condition';

export const LASTS_UNTIL_KINDS = ['turn', 'time', 'event'] as const;

export const TURN_BOUNDARIES = ['start', 'end'] as const;

export const CLOCKS = ['holder', 'source', 'nextHero', 'any'] as const;

export const TURN_SPANS = ['nextTurn', 'currentTurn', 'currentRound', 'nextRound'] as const;
/** The counts a "2nd next turn" moment can wait for. */
export const NEXT_TURN_COUNTS = [2, 3, 4, 5] as const;

export const TIME_UNITS = ['rounds', 'minutes', 'hours', 'days'] as const;

/**
 * `held`: the creature the effect is tied to, named by its `heldActorUuid` flag.
 * The sheet offers it only when the effect can name that creature.
 */
export const EVENT_SUBJECTS = ['holder', 'source', 'held'] as const;

export const LASTS_UNTIL_EVENTS = [
	'attack',
	'move',
	'castSpell',
	'takeDamage',
	'healed',
	'zeroHp',
	'die',
	'loseConcentration',
	'useAgain',
	'effectEnds',
	'nextRoll',
	'nextDamage',
	'nextSpell',
	'inactiveRound',
	'wounded',
	'chargeGained',
	'rest',
	'safeRest',
	'fieldRest',
	'combatEnd',
	'gain',
	'applyEffect',
	'tempHpGone',
] as const;

export const SAVE_KEYS = ['strength', 'dexterity', 'intelligence', 'will'] as const;

/** The saves an Escape can allow. The author picks any set of them. */
export const ESCAPE_SAVES = SAVE_KEYS;

/** The skills an Escape can allow, besides its saves: every skill, in the order of their names. */
export const ESCAPE_SKILLS: readonly SkillKeyType[] = SKILL_KEYS;

/** The name in a Form: the actor's own, the form's, or both. */
export const ACTOR_TRANSFORM_NAMES = ['own', 'form', 'both'] as const;

/** A part of the look in a Form: the actor's own or the form's. */
export const ACTOR_TRANSFORM_PARTS = ['own', 'form'] as const;

export type ActorTransformName = (typeof ACTOR_TRANSFORM_NAMES)[number];
export type ActorTransformPart = (typeof ACTOR_TRANSFORM_PARTS)[number];

export interface ActorTransformLook {
	name: ActorTransformName;
	/** The art, the token ring and the portrait. */
	art: ActorTransformPart;
	vision: ActorTransformPart;
	light: ActorTransformPart;
}

export const DEFAULT_ACTOR_TRANSFORM_LOOK: Readonly<ActorTransformLook> = {
	name: 'own',
	art: 'form',
	vision: 'own',
	light: 'own',
};

/** A number in a Form: the actor's own, the higher of the two, or the creature's. */
export const ACTOR_TRANSFORM_NUMBER_CHOICES = ['keep', 'higher', 'form'] as const;

export type ActorTransformNumberChoice = (typeof ACTOR_TRANSFORM_NUMBER_CHOICES)[number];

/** The rows of numbers, in the order of the window. `defenses` are resistances and immunities. */
export const ACTOR_TRANSFORM_NUMBER_ROWS = [
	'hp',
	'armor',
	'saves',
	'speeds',
	'size',
	'defenses',
] as const;

export type ActorTransformNumberRow = (typeof ACTOR_TRANSFORM_NUMBER_ROWS)[number];

/** The rows that can use the higher of the two numbers. */
export const HIGHER_NUMBER_ROWS: readonly ActorTransformNumberRow[] = ['saves', 'speeds'];

export type ActorTransformNumberChoices = Record<
	ActorTransformNumberRow,
	ActorTransformNumberChoice
>;

/** Look only: every number is the actor's own, except the size. */
export const LOOK_ONLY_NUMBERS: Readonly<ActorTransformNumberChoices> = {
	hp: 'keep',
	armor: 'keep',
	saves: 'keep',
	speeds: 'keep',
	size: 'form',
	defenses: 'keep',
};

/** The maximum HP of a Form whose HP is not kept: the creature's, or a custom number or formula. */
export const ACTOR_TRANSFORM_MAX_HP_SOURCES = ['creature', 'custom'] as const;

export interface ActorTransformHpChoices {
	max: (typeof ACTOR_TRANSFORM_MAX_HP_SOURCES)[number];
	formula: string;
	endAtZero: boolean;
	/** Only with `endAtZero`: the damage above the Form's HP goes on to the actor. */
	extraDamage: boolean;
}

export const DEFAULT_ACTOR_TRANSFORM_HP: Readonly<ActorTransformHpChoices> = {
	max: 'creature',
	formula: '',
	endAtZero: true,
	extraDamage: false,
};

/** The values that each keep their current value at the end of a Form, or go back. */
export const KEPT_AT_END = ['hp', 'tempHp', 'wounds', 'pools'] as const;

export type ActorTransformKeepAtEnd = Record<(typeof KEPT_AT_END)[number], boolean>;

export const KEEP_ALL_AT_END: Readonly<ActorTransformKeepAtEnd> = {
	hp: true,
	tempHp: true,
	wounds: true,
	pools: true,
};

/** The groups of things that a Form keeps or makes Unusable. Class and subclass items are in none. */
export const KEEP_GROUPS = [
	'classFeatures',
	'spells',
	'ancestry',
	'boons',
	'weapons',
	'unarmedStrike',
	'armor',
	'otherItems',
	'monsterAbilities',
] as const;

export type KeepGroup = (typeof KEEP_GROUPS)[number];

export interface ActorTransformKeep {
	groups: Record<KeepGroup, boolean>;
	/** The single ticks of a manual Form, by item id. A tick wins over its group. */
	items: Record<string, boolean>;
	/** The identifiers of the items that a Form from an item always keeps, also when they are gained later. */
	always?: readonly string[];
	/** The identifiers of the items that a Form from an item never keeps. It wins over Always keep. */
	never?: readonly string[];
}

export const KEEP_ALL: Readonly<ActorTransformKeep> = {
	groups: Object.fromEntries(KEEP_GROUPS.map((group) => [group, true])) as Record<
		KeepGroup,
		boolean
	>,
	items: {},
};

/** The kinds of the creature's abilities that a Form can give. Actions include the attack sequence. */
export const ACTOR_TRANSFORM_ABILITY_KINDS = [
	'features',
	'actions',
	'bloodied',
	'lastStand',
] as const;

export type ActorTransformAbilityKind = (typeof ACTOR_TRANSFORM_ABILITY_KINDS)[number];

/** The kind of each subtype of a monster ability. A missing subtype is a feature. */
export const ACTOR_TRANSFORM_ABILITY_KIND_OF_SUBTYPE: Readonly<
	Partial<Record<string, ActorTransformAbilityKind>>
> = {
	feature: 'features',
	action: 'actions',
	attackSequence: 'actions',
	bloodied: 'bloodied',
	lastStand: 'lastStand',
};

export interface ActorTransformAbilities extends Record<ActorTransformAbilityKind, boolean> {
	/** The actions that a hero spends on an Action with no cost of its own. */
	actionCost: number;
}

export const DEFAULT_ACTOR_TRANSFORM_ABILITIES: Readonly<ActorTransformAbilities> = {
	features: true,
	actions: true,
	bloodied: false,
	lastStand: false,
	actionCost: 1,
};

/** Look only gives none of the creature's abilities. */
export const LOOK_ONLY_ABILITIES: Readonly<ActorTransformAbilities> = {
	...DEFAULT_ACTOR_TRANSFORM_ABILITIES,
	features: false,
	actions: false,
};

/** Every choice of a Form that a preset holds. Single item ticks are for one actor, so a preset has none. */
export interface ActorTransformSettings {
	look: ActorTransformLook;
	numbers: ActorTransformNumberChoices;
	hp: ActorTransformHpChoices;
	keepAtEnd: ActorTransformKeepAtEnd;
	keep: Record<KeepGroup, boolean>;
	abilities: ActorTransformAbilities;
}

/** An item that Always keep or Never keep names. It matches the actor's items by identifier. */
export interface KeptItem {
	identifier: string;
	name: string;
	img: string | null;
	uuid: string;
}

/** Which creature a Form from an item is: always the same one, one that the player chooses from a list, or none. */
export const ACTOR_TRANSFORM_CREATURE_CHOICES = ['one', 'list', 'none'] as const;

export type ActorTransformCreatureChoice = (typeof ACTOR_TRANSFORM_CREATURE_CHOICES)[number];

/** A creature as the effect names it. */
export interface ActorTransformCreatureRef {
	uuid: string;
	name: string;
	img: string | null;
}

/** An item as the effect names it. */
export interface ActorTransformItemRef {
	uuid: string;
	name: string;
	img: string | null;
}

/** Where the extra features of a Form come from: nothing, a feature group of the actor, or a list of items. */
export const ACTOR_TRANSFORM_FEATURE_SOURCES = ['none', 'group', 'list'] as const;

export type ActorTransformFeatureSource = (typeof ACTOR_TRANSFORM_FEATURE_SOURCES)[number];

/** Features to choose: extra features that the player chooses at each start, and that work only in the Form. */
export interface ActorTransformFeatureChoice {
	from: ActorTransformFeatureSource;
	/** The feature group of `group`. */
	group: string;
	/** The items of `list`. */
	items: ActorTransformItemRef[];
	/** How many the player can choose, before More Features to Choose. */
	count: number;
	/** The uuids that the user chose, on the copy of the settings that a card applies. */
	chosen?: string[];
}

/** Features to choose of a new transformation, and of one from before this part: nothing to choose. */
export const noFeaturesToChoose = (): ActorTransformFeatureChoice => ({
	from: 'none',
	group: '',
	items: [],
	count: 1,
});

/** The look of a Form with no creature. */
export interface NoCreatureLook {
	img: string | null;
	/** A size category. */
	size: string;
}

export const DEFAULT_NO_CREATURE_LOOK: Readonly<NoCreatureLook> = { img: null, size: 'medium' };

/** The settings of a transformation effect on an item: a Form with all its settings, and no preset link. */
export interface ItemActorTransformation extends ActorTransformSettings {
	creatureChoice: ActorTransformCreatureChoice;
	/** The creature of `one`. */
	creature: ActorTransformCreatureRef | null;
	/** The creatures of `list`. */
	creatures: ActorTransformCreatureRef[];
	/** The look of `none`. Its abilities are More abilities. */
	none: NoCreatureLook;
	always: KeptItem[];
	never: KeptItem[];
	/** Item data that the Form adds. */
	moreAbilities: ({ type: string } & Record<string, unknown>)[];
	endable: boolean;
	/** The temp HP linked to the Form stay, linked to the next Form, when the creature changes form. */
	keepTempHpOnChange: boolean;
	features: ActorTransformFeatureChoice;
}

const KEEP_NONE = Object.fromEntries(KEEP_GROUPS.map((group) => [group, false])) as Record<
	KeepGroup,
	boolean
>;

const HIGHER_SAVES_AND_SPEEDS: Readonly<ActorTransformNumberChoices> = {
	...LOOK_ONLY_NUMBERS,
	saves: 'higher',
	speeds: 'higher',
};

const SHARED_SETTINGS = {
	look: DEFAULT_ACTOR_TRANSFORM_LOOK,
	hp: DEFAULT_ACTOR_TRANSFORM_HP,
	keepAtEnd: KEEP_ALL_AT_END,
	abilities: DEFAULT_ACTOR_TRANSFORM_ABILITIES,
};

/** The presets that come with the system, in the order of the window. All of them change art, portrait and size. */
export const SHIPPED_ACTOR_TRANSFORM_PRESETS = {
	lookOnly: {
		...SHARED_SETTINGS,
		numbers: LOOK_ONLY_NUMBERS,
		keep: KEEP_ALL.groups,
		abilities: LOOK_ONLY_ABILITIES,
	},
	extraAbilities: {
		...SHARED_SETTINGS,
		numbers: HIGHER_SAVES_AND_SPEEDS,
		keep: KEEP_ALL.groups,
	},
	keepHpAndArmor: {
		...SHARED_SETTINGS,
		numbers: HIGHER_SAVES_AND_SPEEDS,
		keep: KEEP_NONE,
	},
	fullCreature: {
		...SHARED_SETTINGS,
		numbers: {
			hp: 'form',
			armor: 'form',
			saves: 'form',
			speeds: 'form',
			size: 'form',
			defenses: 'form',
		},
		keep: KEEP_NONE,
	},
} as const satisfies Record<string, ActorTransformSettings>;

export type ShippedActorTransformPreset = keyof typeof SHIPPED_ACTOR_TRANSFORM_PRESETS;

/** The preset that the Transform window starts with. */
export const FIRST_ACTOR_TRANSFORM_PRESET: ShippedActorTransformPreset = 'keepHpAndArmor';

/** From no armor to the most armor, so a step lower is the type before. */
export const MONSTER_ARMOR_TYPES = ['none', 'medium', 'heavy'] as const;

export type MonsterArmorType = (typeof MONSTER_ARMOR_TYPES)[number];

export const SPEED_TYPES = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;

export type SpeedType = (typeof SPEED_TYPES)[number];

export type LastsUntilKind = (typeof LASTS_UNTIL_KINDS)[number];
export type TurnBoundary = (typeof TURN_BOUNDARIES)[number];
export type Clock = (typeof CLOCKS)[number];
export type TurnSpan = (typeof TURN_SPANS)[number];
export type TimeUnit = (typeof TIME_UNITS)[number];
export type EventSubject = (typeof EVENT_SUBJECTS)[number];
export type LastsUntilEvent = (typeof LASTS_UNTIL_EVENTS)[number];
export type EscapeSave = (typeof ESCAPE_SAVES)[number];
export type EscapeSkill = SkillKeyType;
