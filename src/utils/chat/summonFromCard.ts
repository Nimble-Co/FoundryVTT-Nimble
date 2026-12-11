import type { SummonCreatureNode } from '#types/effectTree.js';
import getDeterministicBonus from '../../dice/getDeterministicBonus.js';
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
): SummonDefinition | null {
	if (identifier) {
		return summons.find((summon) => summon.identifier === identifier) ?? null;
	}
	return summons.length === 1 ? summons[0] : null;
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
	const definition = definitionForStep(summons, node.summonIdentifier);
	if (!definition) {
		ui.notifications?.warn('NIMBLE.summons.noRule', { localize: true });
		return;
	}

	const item = cardItem(card);
	await summonCreature({
		summoner: summoner as never,
		definition,
		sourceUuid: (item as { uuid?: string } | null)?.uuid ?? '',
		sourceName: (item as { name?: string | null } | null)?.name ?? definition.source,
		count: countForStep(
			node.count,
			(summoner as { getRollData?(): Record<string, unknown> }).getRollData?.() ?? {},
		),
	});
}
