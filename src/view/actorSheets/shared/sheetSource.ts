/**
 * The plain input of a sheet view model. An adapter builds these from `actor.reactive`;
 * a test or a story writes them by hand. Nothing here reads Foundry.
 */

/** Gives back the final words for a key in `public/lang/en.json`. */
export type Localize = (key: string) => string;

/** As `Localize`, and fills the `{name}` slots of the string. */
export type Format = (key: string, data: Record<string, string>) => string;

export interface RuleLike {
	id: string;
	type: string;
	/** not disabled, and its predicate is true now */
	active: boolean;
	/** the number that a `value` formula gives now; absent when the rule has no number */
	amount?: number;
	/** the other fields of the rule, as stored */
	fields: Record<string, unknown>;
}

export interface ItemLike {
	id: string;
	uuid: string;
	name: string;
	img: string;
	type: string;
	system: Record<string, unknown>;
	rules: RuleLike[];
	/** the actor cannot use it now; absent = usable */
	unusable?: boolean;
	/** the name of the feature that replaces it now; absent = not replaced */
	replacedBy?: string;
	/** the id of the effect of the Form that the item is a part of; absent = not a part of a Form */
	formId?: string;
	/** a Granted Spell: the id of the item that gives it; absent = no grant gave it */
	grantedBy?: string;
	/** a Granted Spell: the mana a cast at its grant's tier costs; absent = the spell tier */
	castMana?: number;
	/** the compendium document this item was granted from, when level-up recorded one */
	compendiumSource?: string;
}

export interface EffectLike {
	id: string;
	name: string;
	img: string;
	disabled: boolean;
	/** on, but off for now, such as the effect of an item that is Unusable in a Form */
	suppressed?: boolean;
	statuses: string[];
	/** the uuid of the document that made the effect */
	origin: string | null;
	/** the item that holds the effect; null for an effect on the actor */
	itemId: string | null;
	/** a timed or one-off effect, not one that an item keeps on */
	temporary: boolean;
	/** how long it lasts, in words; empty for no end */
	duration: string;
	/** Lasts Until as the holder reads it: "Until the end of your next turn"; empty for none */
	lastsUntil: string;
	/** the name of the document in the origin: "Snowblind" */
	sourceName: string;
	/** the user owns the holder and the effect has an Escape DC; `dc` is null when it is not a number */
	escape: { dc: number | null } | null;
	description: string;
	/** the labels of the pools that are emptied when the effect ends */
	poolsLost: string[];
	/** the stacks of an effect with Stacks on; missing or 1 shows no count */
	stacks?: number;
	/** the rules of the effect, with the amounts that they applied */
	rules: RuleLike[];
	/**
	 * The effect exists so a duration can end a summon. The companion row is the surface,
	 * so the Effects tab leaves it out.
	 */
	bookkeeping?: boolean;
}

/** A condition of the system, on the actor or not. */
export interface ConditionLike {
	id: string;
	name: string;
	img: string;
	active: boolean;
	/** plain text */
	description: string;
	/** how long it lasts, in words; empty for no end */
	duration: string;
	/** Lasts Until as the holder reads it; empty for none */
	lastsUntil: string;
	/** the name of the effect that gives it, if any */
	source: string;
	/** the effect that gives it; null for one the system sets */
	effectId: string | null;
	/** as on an effect: the user can try to Escape it */
	escape: { dc: number | null } | null;
	/** as on an effect: the stacks of the effect that gives it */
	stacks?: number;
	/** on, but the creature is immune to it: it does nothing now */
	dormant?: boolean;
}

export interface DicePoolLike {
	id: string;
	label: string;
	icon?: string;
	/** for example `d6` */
	dieSize: string;
	max: number;
	faces: number[];
}

export interface ChargePoolLike {
	id: string;
	label: string;
	icon?: string;
	current: number;
	max: number;
	temporary?: number;
	/** for example `d8`: each charge is a die that you roll when you spend it */
	dieSize: string | null;
	hidden: boolean;
	/** the author put the pool in the header */
	showAsResource: boolean;
	hideMax?: boolean;
}
