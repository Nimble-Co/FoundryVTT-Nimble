import { SYSTEM_ID } from '#system';
import type { CardInitiativeHitDice } from '#types/initiativeHitDice.d.ts';
import { isRuleAutomationEnabled } from '../../settings/automationSettings.js';
import { actorRules } from '../actor/actorRules.js';
import { adjustTemporaryHitDice, hitDiceUpdate } from '../actor/temporaryHitDice.js';

/** The combat whose Initiative gave this hero its Hit Dice. */
export const INITIATIVE_HIT_DICE_COMBAT_FLAG = 'initiativeHitDiceCombat';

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

/** The temporary dice of the size after a change, and how many the change really moved. */
function grantChange(actor: InitiativeHitDiceActor, dieSize: number, change: number) {
	const before = actor.system?.attributes?.hitDice?.[dieSize] ?? {};
	const after = adjustTemporaryHitDice(before, change);
	return {
		moved: after.temporary - adjustTemporaryHitDice(before, 0).temporary,
		update: change ? hitDiceUpdate(dieSize, after) : {},
	};
}

const combatLasts = (combatId: string) => !!game.combats?.get(combatId);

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
	if (actor.getFlag?.(SYSTEM_ID, INITIATIVE_HIT_DICE_COMBAT_FLAG) === combatId) return null;
	const spec = actorRules<{
		type?: string;
		initiativeHitDiceSpec?: { feature: string; dieSize: number } | null;
	}>(actor).find(
		(rule) => rule?.type === 'initiativeHitDice' && rule.initiativeHitDiceSpec,
	)?.initiativeHitDiceSpec;
	if (!spec) return null;

	const count = Math.max(0, startingActions);
	const given = isRuleAutomationEnabled();
	const grant = given ? grantChange(actor, spec.dieSize, count) : { moved: 0, update: {} };
	await actor.update?.({
		[`flags.${SYSTEM_ID}.${INITIATIVE_HIT_DICE_COMBAT_FLAG}`]: combatId,
		...grant.update,
	});
	return {
		feature: spec.feature,
		dieSize: spec.dieSize,
		count,
		given,
		granted: grant.moved,
		combatId,
	};
}

/** The card button with Feature Effects off: gives the dice the card shows, while its combat lasts. */
export async function giveInitiativeHitDiceOnCard(
	card: InitiativeHitDiceCard,
	actor: InitiativeHitDiceActor | null | undefined,
): Promise<void> {
	const onCard = card.system.initiativeHitDice;
	if (!onCard || onCard.given || !actor || !combatLasts(onCard.combatId)) return;
	const grant = grantChange(actor, onCard.dieSize, onCard.count);
	await card.update({
		'system.initiativeHitDice.given': true,
		'system.initiativeHitDice.granted': grant.moved,
	});
	await actor.update?.(grant.update);
}

/**
 * The starting actions on the card changed: the grant changes to match. A change down
 * takes back only unspent dice, and a later change up gives only what the card still owes.
 */
export async function followInitiativeHitDice(
	card: InitiativeHitDiceCard,
	actor: InitiativeHitDiceActor | null | undefined,
	startingActions: number,
): Promise<void> {
	const onCard = card.system.initiativeHitDice;
	const count = Math.max(0, startingActions);
	if (!onCard || onCard.count === count) return;
	if (!onCard.given || !actor) {
		await card.update({ 'system.initiativeHitDice.count': count });
		return;
	}
	const granted = Number(onCard.granted) || 0;
	const grant = grantChange(actor, onCard.dieSize, count - granted);
	await card.update({
		'system.initiativeHitDice.count': count,
		'system.initiativeHitDice.granted': granted + grant.moved,
	});
	if (Object.keys(grant.update).length > 0) await actor.update?.(grant.update);
}

interface FlagHolder {
	getFlag?(scope: string, key: string): unknown;
}

interface TokenLike {
	actorLink?: boolean;
	_source?: { delta?: { flags?: Record<string, Record<string, unknown> | undefined> } | null };
	actor?: unknown;
}

/** The heroes this combat gave Initiative Hit Dice: world actors, and unlinked tokens on any scene. */
export function initiativeHitDiceHolders(combatId: string): unknown[] {
	const holders = new Set<unknown>();
	for (const actor of (game.actors?.contents ?? []) as unknown as FlagHolder[]) {
		if (actor.getFlag?.(SYSTEM_ID, INITIATIVE_HIT_DICE_COMBAT_FLAG) === combatId)
			holders.add(actor);
	}
	for (const scene of game.scenes?.contents ?? []) {
		for (const token of scene.tokens.contents as unknown as TokenLike[]) {
			if (token.actorLink) continue;
			const flags = token._source?.delta?.flags?.[SYSTEM_ID];
			if (flags?.[INITIATIVE_HIT_DICE_COMBAT_FLAG] === combatId && token.actor)
				holders.add(token.actor);
		}
	}
	return [...holders];
}
