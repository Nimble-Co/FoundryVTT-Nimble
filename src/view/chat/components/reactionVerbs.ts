import type { ReactionVerb } from '#types/components/IncomingReactionPrompts.d.ts';
import type { IncomingReactionEntry } from '#utils/incomingReactions/incomingReactionEntry.ts';

/** The icon and words of each kind of use, and its place among the rows of one actor on Change This Roll. */
const REACTION_VERB_LOOK: {
	readonly [V in ReactionVerb]: { icon: string; word: string; place: number };
} = {
	reroll: {
		icon: 'fa-solid fa-rotate-left',
		word: 'NIMBLE.chat.incomingReactions.verbs.reroll',
		place: 0,
	},
	change: { icon: 'fa-solid fa-pen', word: 'NIMBLE.chat.incomingReactions.verbs.change', place: 1 },
	crit: { icon: 'fa-solid fa-burst', word: 'NIMBLE.chat.incomingReactions.verbs.crit', place: 2 },
	effect: {
		icon: 'fa-solid fa-dice-d20',
		word: 'NIMBLE.chat.incomingReactions.verbs.effect',
		place: 3,
	},
	result: {
		icon: 'fa-solid fa-check',
		word: 'NIMBLE.chat.incomingReactions.verbs.result',
		place: 4,
	},
	addDamage: {
		icon: 'fa-solid fa-dice-d6',
		word: 'NIMBLE.chat.incomingReactions.spendPoolForDamage',
		place: 5,
	},
	interpose: {
		icon: 'fa-solid fa-shield-heart',
		word: 'NIMBLE.chat.incomingReactions.interpose',
		place: 6,
	},
};

export function reactionVerbIcon(verb: ReactionVerb): string {
	return REACTION_VERB_LOOK[verb].icon;
}

export function reactionVerbWord(verb: ReactionVerb): string {
	return REACTION_VERB_LOOK[verb].word;
}

export function reactionVerb(entry: IncomingReactionEntry): ReactionVerb {
	if (entry.kind === 'reroll') return entry.use ?? 'reroll';
	if (entry.kind === 'spendPoolForDamage') return 'addDamage';
	return 'interpose';
}

export function sortByVerb(entries: IncomingReactionEntry[]): IncomingReactionEntry[] {
	const place = (entry: IncomingReactionEntry) => REACTION_VERB_LOOK[reactionVerb(entry)].place;
	return [...entries].sort((a, b) => place(a) - place(b));
}
