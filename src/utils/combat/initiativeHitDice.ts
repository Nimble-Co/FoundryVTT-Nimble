import { SYSTEM_ID } from '#system';
import type { CardInitiativeHitDice } from '#types/initiativeHitDice.d.ts';
import { isRuleAutomationEnabled } from '../../settings/automationSettings.js';
import { actorRules } from '../actor/actorRules.js';
import { adjustTemporaryHitDice } from '../actor/temporaryHitDice.js';

/** The combat whose Initiative gave this hero its Hit Dice. */
const COMBAT_FLAG = 'initiativeHitDiceCombat';

interface InitiativeHitDiceActor {
	rules?: Iterable<unknown>;
	getFlag?(scope: string, key: string): unknown;
	system?: { attributes?: { hitDice?: Record<string, { current?: number; temporary?: number }> } };
	update?(changes: Record<string, unknown>): Promise<unknown>;
}

interface InitiativeHitDiceCard {
	system: { initiativeHitDice?: CardInitiativeHitDice | null };
	update(changes: Record<string, unknown>): Promise<unknown>;
}

function adjustment(
	actor: InitiativeHitDiceActor,
	dieSize: number,
	change: number,
): Record<string, number> {
	if (!change) return {};
	const after = adjustTemporaryHitDice(actor.system?.attributes?.hitDice?.[dieSize] ?? {}, change);
	return {
		[`system.attributes.hitDice.${dieSize}.current`]: after.current,
		[`system.attributes.hitDice.${dieSize}.temporary`]: after.temporary,
	};
}

async function adjust(actor: InitiativeHitDiceActor, dieSize: number, change: number) {
	const changes = adjustment(actor, dieSize, change);
	if (Object.keys(changes).length > 0) await actor.update?.(changes);
}

/**
 * The Temporary Hit Dice an Initiative roll in a combat gives: one for each starting
 * action, one time for each combat. With Feature Effects on, the hero has them now.
 * Null with no rule, with no combat, or when this combat gave them.
 */
export async function rollInitiativeHitDice(
	actor: InitiativeHitDiceActor | null | undefined,
	combatId: string | null,
	startingActions: number,
): Promise<CardInitiativeHitDice | null> {
	if (!actor?.rules || !combatId) return null;
	if (actor.getFlag?.(SYSTEM_ID, COMBAT_FLAG) === combatId) return null;
	const spec = actorRules<{
		type?: string;
		initiativeHitDiceSpec?: { feature: string; dieSize: number } | null;
	}>(actor).find(
		(rule) => rule?.type === 'initiativeHitDice' && rule.initiativeHitDiceSpec,
	)?.initiativeHitDiceSpec;
	if (!spec) return null;

	const onCard: CardInitiativeHitDice = {
		feature: spec.feature,
		dieSize: spec.dieSize,
		count: Math.max(0, startingActions),
		given: false,
		combatId,
	};
	onCard.given = isRuleAutomationEnabled();
	await actor.update?.({
		[`flags.${SYSTEM_ID}.${COMBAT_FLAG}`]: combatId,
		...(onCard.given ? adjustment(actor, onCard.dieSize, onCard.count) : {}),
	});
	return onCard;
}

/** A button on the card: the Hit Dice. */
export async function giveInitiativeHitDiceOnCard(
	card: InitiativeHitDiceCard,
	actor: InitiativeHitDiceActor | null | undefined,
): Promise<void> {
	const onCard = card.system.initiativeHitDice;
	if (!onCard || onCard.given || !actor) return;
	await card.update({ 'system.initiativeHitDice.given': true });
	await adjust(actor, onCard.dieSize, onCard.count);
}

/** The starting actions on the card changed: the grant changes to match, in temporary dice only. */
export async function followInitiativeHitDice(
	card: InitiativeHitDiceCard,
	actor: InitiativeHitDiceActor | null | undefined,
	startingActions: number,
): Promise<void> {
	const onCard = card.system.initiativeHitDice;
	const count = Math.max(0, startingActions);
	if (!onCard || onCard.count === count) return;
	const change = count - onCard.count;
	await card.update({ 'system.initiativeHitDice.count': count });
	if (onCard.given && actor) await adjust(actor, onCard.dieSize, change);
}
