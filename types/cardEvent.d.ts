import type { MoveNode, UseItemFreeOf, UseItemRef } from '#types/effectTree.js';
import type { EffectPayload } from '#types/effectPayload.d.ts';
import type { MovementOffer } from '#types/movement.js';
import type { ActivationEvents } from '#utils/chat/activationEvents.js';
import type { DocLink } from '#utils/documents/docLink.ts';
import type { Moment } from '#utils/lastsUntil/momentReached.js';

/**
 * A data value of a card text: plain text, a number, a lang text that each reader localizes, a
 * Lasts Until moment that each reader reads as a sentence, or a document name that opens it.
 */
export type CardEventValue = string | number | CardEventText | CardEventLastsUntil | CardEventLink;

/** A document name that opens its sheet for a reader who may see it; else plain text. */
export interface CardEventLink {
	link: DocLink;
}

/** A Lasts Until moment, read by the holder of the effect: "Until your next attack". */
export interface CardEventLastsUntil {
	lastsUntil: Moment;
	/** The name of the creature that put the effect on, when it is not the holder. */
	source?: string;
}

/** A lang key and its data, localized on each client when the card renders. */
export interface CardEventText {
	key: string;
	data?: Record<string, CardEventValue>;
}

export type CardEventKind =
	| 'effectEnded'
	| 'freeUse'
	| 'poolGain'
	| 'poolRoll'
	| 'movementOffer'
	| 'interpose'
	| 'healthState'
	| 'damage'
	| 'saveRequest'
	| 'tempHpChoice'
	| 'escape'
	| 'stackGain'
	| 'waitingEnd'
	| 'emptyPool'
	| 'critDiceSave'
	| 'formRefused';

/** The creature a line of the Events strip is about. Its owner or a GM acts on the line. */
export interface HolderLine {
	holderUuid: string;
	holderName: string;
}

/** One effect that a moment ended, with the data to make it again. */
export interface EndedEffectRow extends HolderLine {
	effectId: string;
	name: string;
	img: string;
	sourceName: string;
	effect: Record<string, unknown>;
}

/** A save that an event asks of a creature (Save on an Event), and how it stands. */
export interface SaveRequestAction extends HolderLine {
	kind: 'saveRequest';
	effectId: string;
	effectName: string;
	/** The item the effect came from, when its name is not the effect's name. */
	itemName?: string;
	save: string;
	dc: number;
	state: 'waiting' | 'kept';
	total?: number;
	/** The save card that answers the line, once its result is known. */
	saveMessageId?: string;
}

/** Temp HP do not combine: the owner keeps the amount the creature has or takes the new one. */
export interface TempHpChoiceAction extends HolderLine {
	kind: 'tempHpChoice';
	had: number;
	amount: number;
	/** The effect that gives the new amount, which owns it once taken. */
	effectUuid: string | null;
	state: 'waiting' | 'kept' | 'took';
}

/** An Escape with no DC: the roll waits for the table to judge it, or it failed. */
export interface EscapeRulingAction extends HolderLine {
	kind: 'escapeRuling';
	effectId: string;
	effectName: string;
	state: 'waiting' | 'failed';
	/** The roll card of the Escape. The line can move to another card that its readers read. */
	rollMessageId?: string;
}

/** Damage or Wounds a Damage Each Turn rule gave at a turn moment, and how it stands. */
export interface TurnDamageAction extends HolderLine {
	kind: 'turnDamage';
	amount: number;
	damageType: string;
	wounds: number;
	/** The creature whose rule it is, for the damage types' follow-ups. */
	sourceUuid: string | null;
	/** waiting: Feature Effects off, a click deals it. dealt: on the creature. undone: taken back. */
	state: 'waiting' | 'dealt' | 'undone';
	/** What the damage took, so Undo gives back the same. */
	hpLost?: number;
	tempLost?: number;
	woundsGained?: number;
}

/** The drop to 0 HP of a 0 HP at End rule when its effect ended, and how it stands. */
export interface ZeroHpAction extends HolderLine {
	kind: 'zeroHp';
	effectName: string;
	/** waiting: Feature Effects off, a click drops the HP. dropped: done. undone: given back. */
	state: 'waiting' | 'dropped' | 'undone';
	/** The HP the drop took, so Undo gives back the same. */
	hpLost?: number;
}

/** The "At N stacks" effect of a stacking effect, and how it stands. */
export interface StackGainAction extends HolderLine {
	kind: 'stackGain';
	count: number;
	stackedName: string;
	gainedName: string;
	/** waiting: Feature Effects off, a click puts it on. gained: on the creature. undone: taken off. */
	state: 'waiting' | 'gained' | 'undone';
	gainedUuid?: string;
	/** What a click on a waiting line puts on. */
	payload?: EffectPayload;
}

/** The moment that ends effects: where their ended lines go and why. `EndMoment` adds to it. */
export interface WaitingEndMoment {
	/** Finds the card of the moment (`momentKeys`). Without a key, the ends get their own card. */
	key?: string;
	heading: CardEventText;
	/** Why they ended, on each line, when the heading does not say it. */
	reason?: CardEventText;
	/** The card of the action that ended them. Its Events strip takes the lines, not a moment card. */
	hostId?: string;
	/** Who sees the card of the moment. Empty or missing: everyone. */
	whisper?: string[];
}

/** Feature Effects off: an end that a moment reached waits for a click on End. */
export interface WaitingEndAction extends HolderLine {
	kind: 'waitingEnd';
	effectId: string;
	effectName: string;
	/** waiting: End ends it. ending: a click ends it now. gone: it was off when End was clicked. */
	state: 'waiting' | 'ending' | 'gone';
	end: WaitingEndMoment;
	/** The Lasts Until moment that was reached, for the ended line. */
	endedBy?: Moment;
	/** The roll card of an Escape that passed: End escapes, with the damage of the escape. */
	escapeRollId?: string;
}

/** Feature Effects off: a pool that an Empty Pools at End rule empties waits for a click. */
export interface EmptyPoolAction extends HolderLine {
	kind: 'emptyPool';
	poolId: string;
	poolLabel: string;
	state: 'waiting' | 'emptied';
}

/** Feature Effects off: what the result of a crit dice save changes waits for a click. */
export interface CritDiceSaveAction {
	kind: 'critDiceSave';
	/** The creature whose rule asked for the save. */
	actorUuid: string;
	actorName: string;
	saveMessageId: string;
	outcome: 'pass' | 'fail' | 'unknown';
	/** A click also takes back what an earlier click did: the dice go back, or the use is spent. */
	restoresDice?: boolean;
	spendsUse?: boolean;
	state: 'waiting' | 'done';
}

/** Lines of one creature on one card that share a Choose one name: using one removes the others. */
export interface LineChoice {
	name: string;
	holderUuid: string;
}

/** What a free use does not spend or check. Unlocked tier: the spell casts above it. */
export type FreeUseOf = UseItemFreeOf | 'unlockedTier';

/** What led to a free use. */
export interface FreeUseCause {
	/** The rules whose free uses led to this one, as `ruleKey()` gives them. A rule does not set itself off again. */
	causedBy?: string[];
	/** The effect of the Form whose start gave this use. A spell cast with it does not end that Form. */
	sparesForm?: string;
}

/** The spell tiers of a free spell. 0 is a cantrip. */
export interface SpellTierRange {
	lowest: number;
	highest: number;
}

/** The schools a free spell can come from. */
export interface SpellSchoolFilter {
	/** A school that the hero's features give. */
	known?: boolean;
	/** A school that the hero did not cast a spell from this turn. */
	notCastThisTurn?: boolean;
}

/** A free use that waits for a click: the button uses one of the items, in its normal window. */
export interface FreeUseAction extends HolderLine {
	kind: 'freeUse';
	items: UseItemRef[];
	/** In place of `items`: a spell the holder knows, can use and can cast now, in these tiers. */
	spellTiers?: SpellTierRange;
	/** With `spellTiers`: only spells of these schools. */
	spellSchools?: SpellSchoolFilter;
	free: FreeUseCause & {
		of: FreeUseOf[];
		reason: CardEventText;
		upcast?: boolean;
		/** The pool that pays 1 charge when the item is used. */
		chargePool?: string;
		/** The use gives no temp HP. */
		noTempHp?: boolean;
		/** No upcast above this tier, and free of mana, no tier up to it costs mana. */
		highestTier?: number;
		/** The use spends its actions. */
		spendsAction?: boolean;
		/** The use is a reaction: its line and tag say Reaction. */
		reaction?: boolean;
		/** The actions the use spends, in place of the item's action cost. */
		actionCost?: number;
		/** The damage of the use is multiplied by it. */
		damageMultiplier?: number;
		/** The tokens the use targets, by uuid, in place of the user's targets. */
		targets?: string[];
	};
	/** The use starts with the roll mode that the attack on this card has when it is used. */
	sameRollMode?: boolean;
	choice?: LineChoice;
	/** The click leaves out the item that gave the holder's current Form. */
	notCurrentForm?: boolean;
	/** A spell in `items` that the holder does not have is cast from a copy. */
	copyIfNotOwned?: boolean;
	/** waiting: the button shows. using: a click is using it. used: done. */
	state: 'waiting' | 'using' | 'used';
}

/**
 * What a line lets the reader do: Undo an end, roll a save, keep or take temp HP, or move as an
 * offer lets. A Movement Offer line holds its move and the offers it made; the card stores the same
 * offers, so the token carries them.
 */
export type CardEventAction =
	| SaveRequestAction
	| TempHpChoiceAction
	| EscapeRulingAction
	| TurnDamageAction
	| StackGainAction
	| WaitingEndAction
	| EmptyPoolAction
	| CritDiceSaveAction
	| ZeroHpAction
	| FreeUseAction
	| { kind: 'undoEnd'; row: EndedEffectRow }
	| { kind: 'movementOffer'; node: MoveNode; offers: MovementOffer[]; choice?: LineChoice };

/** The icon plate of a line: an image, or a Font Awesome class when there is no image. */
export type CardEventPlate = { img: string; icon?: never } | { icon: string; img?: never };

/** One line of the Events strip of a chat card. */
export type CardEvent = CardEventPlate & {
	id: string;
	kind: CardEventKind;
	text: CardEventText;
	cause?: CardEventText;
	action?: CardEventAction;
	/** The Inline Use that the line heads. */
	useId?: string;
	/** The creatures (token or actor uuids) the line tells of, so their players see it. */
	about?: string[];
	/** When it happened, in ms. The lines show in this order. */
	at: number;
};

/** The moment of a moment card: the key that finds its card, and the heading. */
export interface CardEventMoment {
	key: string;
	heading: CardEventText;
}

/**
 * Where a free use can show as one line: the card of the action that set it off, the card of a
 * moment, or the lines of the use it is a step of. Ids and plain data only, so a GM query can carry it.
 */
export type FreeUseHost = { cardId: string } | { moment: CardEventMoment } | { parentUse: true };

/** Where the lines of a use go once its card exists. False: the caller posts its own card. */
export type EventSink = (events: CardEvent[]) => Promise<boolean>;

/**
 * Where the ends of an event go: the card of the action that caused it, or the card of a moment,
 * seen by `whisper` (empty or missing: everyone).
 */
export type EventHost =
	| { id?: string | null }
	| { moment: CardEventMoment; whisper?: string[] }
	| null
	| undefined;

/** A chat card that can take lines. */
export interface EventHostCard {
	id?: string | null;
	type?: string;
	whisper?: readonly (string | null)[];
	author?: { id?: string | null; isGM?: boolean } | null;
	flags?: Record<string, unknown>;
	update?(changes: object): Promise<unknown>;
}

/** The card that shows a Movement Offer as a line: a card, the card of a moment, or an item use. */
export type MovementOfferHost =
	| { card: EventHostCard }
	| { moment: CardEventMoment }
	| { activation: ActivationEvents };

export type TurnMomentType = 'turnStart' | 'turnEnd';

/** The round and the index in the turn order of a turn, when the combat says them. */
export interface TurnPlace {
	round?: number;
	turn?: number | null;
}
