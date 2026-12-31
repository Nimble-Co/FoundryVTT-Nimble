import type { OtherCreature } from '#types/otherCreature.d.ts';
import { Predicate, type RawPredicate } from '../../etc/Predicate.js';
import { buildTargetDomain } from '../../utils/actor/conditionalBonuses.js';
import { sideTokenOf } from '../../utils/actor/isEnemyAttacker.js';
import {
	isDistractedByAdjacency,
	type SceneToken,
} from '../../utils/combat/isDistractedByAdjacency.js';

const DISTRACTED_TAG = 'target:distracted';

interface RuleOwner {
	uuid?: string | null;
	getDomain(): Set<string>;
	getFlag(scope: string, key: string): unknown;
}

/** `isDistractedByAdjacency` for two actors. False when they have no tokens on the same scene. */
function hasAdjacentAlly(owner: RuleOwner | null | undefined, other: OtherCreature): boolean {
	const token = sideTokenOf(other as Parameters<typeof sideTokenOf>[0]) as SceneToken | null;
	if (!owner?.uuid || !token) return false;
	const ownerToken = [...(token.parent?.tokens ?? [])].find(
		(each) => each.actor?.uuid === owner.uuid,
	);
	return !!ownerToken && isDistractedByAdjacency(ownerToken, token);
}

/**
 * Whether the other creature of a roll is what a rule's "only when the other
 * creature is" predicate asks for. The test sees the other creature's
 * `target:` tags with the marks the owner put on it, and the owner's and the
 * item's own tags without their `target:` tags. An empty predicate always
 * passes; a set one fails when there is no other creature. The tokens are
 * measured only when `target:distracted` would make the predicate pass; no
 * predicate can ask for a tag to be absent.
 */
function otherCreatureMatches(
	raw: Predicate | RawPredicate | null | undefined,
	owner: RuleOwner | null | undefined,
	itemDomain: Iterable<string>,
	other: OtherCreature | null | undefined,
): boolean {
	const predicate = raw instanceof Predicate ? raw : new Predicate((raw ?? {}) as RawPredicate);
	if (predicate.size === 0) return true;
	if (!other) return false;
	const domain = buildTargetDomain(owner, other);
	for (const tag of [...(owner?.getDomain() ?? []), ...itemDomain]) {
		if (!tag.startsWith('target:')) domain.add(tag);
	}
	if (predicate.test(domain)) return true;
	domain.add(DISTRACTED_TAG);
	return predicate.test(domain) && hasAdjacentAlly(owner, other);
}

/** `otherCreatureMatches` for a rule: its actor is the owner, its parent gives the item tags. */
export function ruleOtherCreatureMatches(
	rule: { actor: unknown; parentDomain: Set<string> },
	raw: Predicate | RawPredicate | null | undefined,
	other: OtherCreature | null | undefined,
): boolean {
	return otherCreatureMatches(raw, rule.actor as RuleOwner, rule.parentDomain, other);
}
