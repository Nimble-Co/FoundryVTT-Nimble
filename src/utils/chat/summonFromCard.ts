import { SYSTEM_ID } from '#system';
import type { SummonCreatureNode } from '#types/effectTree.js';
import type { UpcastResult } from '#types/spellScaling.js';
import getDeterministicBonus from '../../dice/getDeterministicBonus.js';
import { keyedQueue } from '../keyedQueue.js';
import createSummonPools from '../summons/createSummonPools.js';
import summonCreature, { placePendingSummon, takesASquare } from '../summons/summonCreature.js';
import type { SummonDefinition } from '../summons/summonRules.js';
import { SUMMONS_PATH } from '../summons/summonRules.js';
import { cardItem, cardUser, type EffectCard } from './applyEffectFromCard.js';

const SUMMONED_FLAG = 'summonedSteps';

interface SummonCardFlags {
	summonPlacement?: Record<string, 'pending' | 'placed' | 'dismissed'>;
	[SUMMONED_FLAG]?: Record<string, string>;
}

const flagsOf = (card: EffectCard) => (card.flags?.[SYSTEM_ID] ?? {}) as SummonCardFlags;

export function placementFromStep(card: EffectCard, nodeId: string) {
	return flagsOf(card).summonPlacement?.[nodeId];
}

/** The cast a summon step of this card brought in, or null while it has not run. */
export function summonedFromStep(card: EffectCard, nodeId: string): string | null {
	const castId = flagsOf(card)[SUMMONED_FLAG]?.[nodeId];
	return typeof castId === 'string' && castId.length > 0 ? castId : null;
}

/**
 * The Summon rule the step names, or the item's only one when it names none.
 *
 * Returning null rather than guessing matters: a spell with two Summon rules and a step that does
 * not say which would otherwise summon whichever happened to come first.
 */
export function definitionForStep(
	summons: readonly SummonDefinition[],
	identifier: string,
	sourceId?: string | null,
): SummonDefinition | null {
	const matches = identifier
		? summons.filter((summon) => summon.identifier === identifier)
		: summons;
	const owned = matches.filter((summon) => summon.sourceId === sourceId);
	const candidates = owned.length ? owned : matches;
	return candidates.length === 1 ? candidates[0] : null;
}

/** The Summon rules of the creature that used the item of the card. */
function summonsOfUser(card: EffectCard): SummonDefinition[] {
	const summoner = cardUser(card) as { system?: Record<string, unknown> } | null;
	return (summoner?.system?.[SUMMONS_PATH] ?? []) as SummonDefinition[];
}

/** Whether the creature this step brings in stands on a square of its own. */
export function stepTakesASquare(card: EffectCard, node: SummonCreatureNode): boolean {
	const definition = definitionForStep(
		summonsOfUser(card),
		node.summonIdentifier,
		cardItem(card)?.id,
	);
	return takesASquare(definition?.rules.presence ?? null);
}

/** How many creatures this use brings in. A formula that will not resolve brings in one. */
export function countForStep(formula: string, rollData: Record<string, unknown>): number {
	const trimmed = formula.trim();
	if (trimmed === '') return 1;
	const resolved = Number(getDeterministicBonus(trimmed, rollData as never));
	if (!Number.isFinite(resolved)) return 1;
	return Math.max(1, Math.trunc(resolved));
}

const casting = keyedQueue();

/** A click while the card is posting must resume its cast, never start another one. */
export async function summonFromCard(
	card: EffectCard,
	node: SummonCreatureNode,
	origin: 'post' | 'button' = 'button',
): Promise<void> {
	const summoner = cardUser(card);
	if (!summoner) return;
	await casting.run(card.id ?? node.id, async () => {
		const existing = summonedFromStep(card, node.id);
		if (existing) {
			if (origin === 'button') await placePendingSummon(summoner as never, existing);
			return;
		}
		await startCast(card, node, summoner, origin === 'post');
	});
}

async function startCast(
	card: EffectCard,
	node: SummonCreatureNode,
	summoner: NonNullable<ReturnType<typeof cardUser>>,
	defer: boolean,
): Promise<void> {
	const item = cardItem(card);
	const definition = definitionForStep(summonsOfUser(card), node.summonIdentifier, item?.id);
	if (!definition) {
		ui.notifications?.warn('NIMBLE.summons.noRule', { localize: true });
		return;
	}

	const spell = card.system as { castManaSpent?: number; upcast?: UpcastResult } | undefined;
	const manaSpent = spell?.castManaSpent;
	const upcastSteps = spell?.upcast?.upcastSteps ?? 0;
	const appliedDeltas = spell?.upcast?.appliedDeltas ?? [];
	const rollData = {
		...(summoner as { getRollData?(): Record<string, unknown> }).getRollData?.(),
		castManaSpent: manaSpent ?? 0,
		upcastSteps,
	};
	const { deathSummonUuid, deathSummonCount, deathSummonRange, attackDicePerUpcast } =
		definition.rules;
	const extraDice = (attackDicePerUpcast ?? 0) * upcastSteps;
	const cast = await summonCreature({
		...(deathSummonUuid
			? {
					death: {
						uuid: deathSummonUuid,
						count: countForStep(deathSummonCount ?? '', rollData),
						range: deathSummonRange ?? null,
					},
				}
			: {}),
		...(defer && card.id && takesASquare(definition.rules.presence)
			? {
					deferPlacement: {
						messageId: card.id,
						stepId: node.id,
						...(extraDice ? { extraDice } : {}),
					},
				}
			: {}),
		usePools: createSummonPools(definition, rollData, appliedDeltas),
		appliedDeltas,
		upcastSteps,
		manaSpent,
		summoner: summoner as never,
		definition,
		sourceUuid: (item as { uuid?: string } | null)?.uuid ?? '',
		sourceName: (item as { name?: string | null } | null)?.name ?? definition.source,
		count: countForStep(node.count, rollData),
	});
	if (!cast) return;

	await card.update({
		...(cast.pendingPlacement
			? { [`flags.${SYSTEM_ID}.summonPlacement.${node.id}`]: 'pending' }
			: {}),
		[`flags.${SYSTEM_ID}.${SUMMONED_FLAG}.${node.id}`]: cast.id,
	});
}
