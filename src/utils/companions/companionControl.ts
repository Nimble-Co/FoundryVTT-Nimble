import type { CompanionKind } from '../../models/actor/CompanionDataModel.js';
import type { SummonController } from '../summons/summonRules.js';

export const GRANTED_CONTROL_FLAG = 'grantedControl';

export interface ControlUser {
	id: string;
	isGM: boolean;
	/** whether this user already owns the creature that is doing the summoning */
	ownsSummoner: boolean;
	/** whether this user owns any player character at all */
	ownsACharacter: boolean;
}

/**
 * Who drives a linked companion in combat.
 *
 * Both published rules split control at the edge of combat and hand it back to the GM outside it,
 * but a Foundry permission has no notion of "only during combat". So the permission follows the
 * in-combat rule, which is the one a player needs to act at all, and out-of-combat control stays a
 * table convention the system does not enforce.
 */
export function controlForKind(kind: CompanionKind | null): SummonController {
	// "they are controlled by the heroes while in combat... Any hero can decide when they take
	// their action" - Adventuring Companions.
	if (kind === 'adventuringCompanion') return 'anyHero';
	// A sidekick is "controlled by the hero's player during combat"; the rules say nothing about a
	// pet, and its own hero is the only sensible answer.
	return 'summoner';
}

/** The users a control setting puts in charge. GMs are left out: they already have access. */
export function controllersOf(
	control: SummonController | null,
	users: readonly ControlUser[],
): string[] {
	if (control === null || control === 'gm') return [];
	return users
		.filter((user) => {
			if (user.isGM) return false;
			return control === 'summoner' ? user.ownsSummoner : user.ownsACharacter;
		})
		.map((user) => user.id);
}

export interface ControlPatch {
	/** the ownership changes to write, including the `-=` deletions that take a grant back */
	ownership: Record<string, number | null>;
	/** who this system is granting, for the flag that remembers what to take back */
	granted: string[];
}

/**
 * The ownership change that puts `wanted` in control, and nothing else.
 *
 * A user who already owned the creature before this system touched it is not recorded as granted,
 * so giving and then taking control away can never strip a permission somebody set by hand. Null
 * when the creature is already in exactly the right state, so callers can skip the write.
 */
export function controlPatch(
	currentOwnership: Record<string, number>,
	grantedBefore: readonly string[],
	wanted: readonly string[],
	ownerLevel: number,
): ControlPatch | null {
	const ownership: Record<string, number | null> = {};
	const granted: string[] = [];

	for (const userId of wanted) {
		if ((currentOwnership[userId] ?? 0) >= ownerLevel) {
			// Already an owner by someone else's choice: leave it, and do not claim it as ours.
			if (grantedBefore.includes(userId)) granted.push(userId);
			continue;
		}
		ownership[userId] = ownerLevel;
		granted.push(userId);
	}

	for (const userId of grantedBefore) {
		if (wanted.includes(userId)) continue;
		if (!(userId in currentOwnership)) continue;
		ownership[`-=${userId}`] = null;
	}

	const sameGrant =
		granted.length === grantedBefore.length && granted.every((id) => grantedBefore.includes(id));
	if (Object.keys(ownership).length === 0 && sameGrant) return null;

	return { ownership, granted };
}
