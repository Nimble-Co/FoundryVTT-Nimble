import { SYSTEM_ID } from '#system';
import { attackerTokenOf } from '#utils/actor/isEnemyAttacker.js';
import { cardTargetTokens } from '#utils/chat/cardTargetTokens.js';
import { cardAttackers } from './cardAttackers.js';

const ITEM_CARD_TYPES = new Set(['feature', 'spell', 'object', 'reaction']);

interface CardToken {
	uuid?: string;
	actor?: { items?: { get(id: string): unknown } } | null;
}

interface MissCard {
	type?: string;
	speaker?: { scene?: string | null; token?: string | null } | null;
	flags?: Record<string, Record<string, unknown> | undefined>;
	system?: {
		isMiss?: boolean;
		isCritical?: boolean;
		targets?: string[];
		activation?: { acquireTargetsFromTemplate?: boolean; template?: { shape?: string } };
	};
}

/** One attacker that missed one target. */
export interface CardMiss {
	attacker: unknown;
	attackerToken: CardToken | null;
	target: unknown;
	sourceItem: unknown;
}

function isArea(card: MissCard): boolean {
	const activation = card.system?.activation;
	return activation?.acquireTargetsFromTemplate === true && !!activation.template?.shape;
}

/**
 * The misses of a card: each attacker that missed, against each target. A minion group card has
 * one attacker for each member. An area and a crit never miss.
 */
export function cardMisses(card: MissCard): CardMiss[] {
	const targets = cardTargetTokens<CardToken>(card).map((token) => token.actor);
	if (card.type === 'minionGroupAttack') {
		return cardAttackers(card, null, null as never)
			.filter((attacker) => attacker.hit === false)
			.flatMap(({ actor, token }) =>
				targets.map((target) => ({
					attacker: actor,
					attackerToken: token as CardToken | null,
					target,
					sourceItem: null,
				})),
			);
	}
	if (!ITEM_CARD_TYPES.has(card.type ?? '')) return [];
	if (card.system?.isMiss !== true || card.system.isCritical === true || isArea(card)) return [];
	const attackerToken = attackerTokenOf(null, card) as CardToken | null;
	const attacker = attackerToken?.actor;
	if (!attacker) return [];
	const itemId = card.flags?.[SYSTEM_ID]?.itemId;
	const sourceItem = typeof itemId === 'string' ? (attacker.items?.get(itemId) ?? null) : null;
	return targets.map((target) => ({ attacker, attackerToken, target, sourceItem }));
}
