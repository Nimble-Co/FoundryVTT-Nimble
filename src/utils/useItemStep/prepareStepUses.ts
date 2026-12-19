import resolveCharacterItemActionCost from '#documents/actor/resolveCharacterItemActionCost.js';
import type { FreeUseHost } from '#types/cardEvent.d.ts';
import type { StepSource } from '#types/useItemStep.d.ts';
import { withCostChange } from '#utils/combat/withCostChange.js';
import { beforeCardSteps } from './beforeCardSteps.js';
import { pickStepItem } from './pickStepItem.js';
import { prepareStepItemUse } from './spellCopy.js';
import { stepUseOptions } from './stepUseOptions.js';

/** The uses that the Use an Item steps before the card start, prepared. */
export interface StepUses {
	/** There is no step to use before the card. */
	none: boolean;
	/** The actions of these uses, which the first item spends with its own. */
	actions: number;
	/** Finish the uses in order. False when one is refused; the uses after it do not run. */
	finish(): Promise<boolean>;
}

/** A step of an Inline Use goes on the same host card; a step of a card goes in the use's lines. */
function stepHost(host: FreeUseHost | undefined): FreeUseHost {
	return host && !('parentUse' in host) ? host : { parentUse: true };
}

const NO_STEPS: StepUses = { none: true, actions: 0, finish: async () => true };

/**
 * Prepare the uses of the item's Use an Item steps before the card: their window opens now, before the
 * item spends anything. Null when one is refused or the player cancels: then nothing is used.
 */
export async function prepareStepUses(
	source: StepSource & Parameters<typeof beforeCardSteps>[0],
	{
		useChain = [],
		free,
	}: { useChain?: readonly string[]; free?: { host?: FreeUseHost } | null } = {},
): Promise<StepUses | null> {
	const nodes = beforeCardSteps(source);
	if (nodes.length < 1) return NO_STEPS;
	const actor = source.actor;
	if (!actor?.prepareItemUse) return null;
	const chain = [...useChain, source.uuid];
	const finishes: Array<() => Promise<boolean>> = [];
	let actions = 0;
	for (const node of nodes) {
		const item = await pickStepItem(source, node, chain);
		if (!item) return null;
		const { options, used } = stepUseOptions(source, node, chain, { host: stepHost(free?.host) });
		const use = await prepareStepItemUse(actor, item, options);
		if (!use) return null;
		if (!node.freeOf.includes('action')) {
			const base = resolveCharacterItemActionCost(actor, item as never);
			actions += (use.actionCostChanges ?? []).reduce(withCostChange, base);
		}
		finishes.push(async () => {
			await use.finish();
			return used();
		});
	}
	return {
		none: false,
		actions,
		finish: async () => {
			for (const finish of finishes) if (!(await finish())) return false;
			return true;
		},
	};
}
