import type { SummonCreatureNode } from '#types/effectTree.js';
import type { UpcastResult } from '#types/spellScaling.js';
import getDeterministicBonus from '../../dice/getDeterministicBonus.js';
import createSummonPools from '../summons/createSummonPools.js';
import summonCreature from '../summons/summonCreature.js';
import type { SummonDefinition } from '../summons/summonRules.js';
import { SUMMONS_PATH } from '../summons/summonRules.js';
import { cardItem, cardUser, type EffectCard } from './applyEffectFromCard.js';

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

/** How many creatures this use brings in. A formula that will not resolve brings in one. */
export function countForStep(formula: string, rollData: Record<string, unknown>): number {
	const trimmed = formula.trim();
	if (trimmed === '') return 1;
	const resolved = Number(getDeterministicBonus(trimmed, rollData as never));
	if (!Number.isFinite(resolved)) return 1;
	return Math.max(1, Math.trunc(resolved));
}

/** Runs a Summon Creature step from its button on the card. */
export async function summonFromCard(card: EffectCard, node: SummonCreatureNode): Promise<void> {
	const summoner = cardUser(card);
	if (!summoner) return;

	const summons = ((summoner as { system?: Record<string, unknown> }).system?.[SUMMONS_PATH] ??
		[]) as SummonDefinition[];
	const item = cardItem(card);
	const definition = definitionForStep(summons, node.summonIdentifier, item?.id);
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
	await summonCreature({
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
}
