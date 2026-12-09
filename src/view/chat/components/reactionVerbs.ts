import type { ReactionVerb } from '#types/components/IncomingReactionPrompts.d.ts';
import type { IncomingReactionEntry } from '#utils/incomingReactions/incomingReactionEntry.ts';

/** The icon and words of each kind of use. Change This Roll lists the rows of one actor in this order. */
const REACTION_VERB_LOOK: { readonly [V in ReactionVerb]: { icon: string; word: string } } = {
	reroll: { icon: 'fa-solid fa-rotate-left', word: 'NIMBLE.chat.incomingReactions.verbs.reroll' },
	change: { icon: 'fa-solid fa-pen', word: 'NIMBLE.chat.incomingReactions.verbs.change' },
	crit: { icon: 'fa-solid fa-burst', word: 'NIMBLE.chat.incomingReactions.verbs.crit' },
	effect: { icon: 'fa-solid fa-dice-d20', word: 'NIMBLE.chat.incomingReactions.verbs.effect' },
	result: { icon: 'fa-solid fa-check', word: 'NIMBLE.chat.incomingReactions.verbs.result' },
	addDamage: {
		icon: 'fa-solid fa-dice-d6',
		word: 'NIMBLE.chat.incomingReactions.spendPoolForDamage',
	},
	interpose: {
		icon: 'fa-solid fa-shield-heart',
		word: 'NIMBLE.chat.incomingReactions.interpose',
	},
};

const REACTION_VERBS = Object.keys(REACTION_VERB_LOOK) as ReactionVerb[];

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
	const place = (entry: IncomingReactionEntry) => REACTION_VERBS.indexOf(reactionVerb(entry));
	return [...entries].sort((a, b) => place(a) - place(b));
}
