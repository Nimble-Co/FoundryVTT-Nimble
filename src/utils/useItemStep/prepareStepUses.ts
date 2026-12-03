import type { EffectNode, UseItemNode } from '#types/effectTree.d.ts';
import type { PreparedUse } from '#types/preparedUse.d.ts';
import type { StepSource } from '#types/useItemStep.d.ts';
import resolveCharacterItemActionCost from '../../documents/actor/resolveCharacterItemActionCost.js';
import { pickStepItem } from './pickStepItem.js';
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

interface StepUser extends StepSource {
	system?: { activation?: { effects?: EffectNode[] } | null };
	actor:
		| (NonNullable<StepSource['actor']> & {
				rules?: unknown[];
				prepareItemUse?(id: string, options: object): Promise<PreparedUse | null>;
		  })
		| null;
}

const NO_STEPS: StepUses = { none: true, actions: 0, finish: async () => true };

const isBeforeCard = (node: EffectNode): node is UseItemNode =>
	node.type === 'useItem' && node.when === 'beforeCard' && !node.parentNode;

/**
 * Prepare the uses of the item's Use an Item steps before the card: their window opens now, before the
 * item spends anything. Null when one is refused or the player cancels: then nothing is used.
 */
export async function prepareStepUses(
	source: StepUser,
	{ useChain = [] }: { useChain?: readonly string[] } = {},
): Promise<StepUses | null> {
	const nodes = (source.system?.activation?.effects ?? []).filter(isBeforeCard);
	if (nodes.length < 1) return NO_STEPS;
	const actor = source.actor;
	if (!actor?.prepareItemUse) return null;
	const chain = [...useChain, source.uuid];
	const finishes: Array<() => Promise<boolean>> = [];
	let actions = 0;
	for (const node of nodes) {
		const item = await pickStepItem(source, node, chain);
		if (!item) return null;
		let used = false;
		const options = stepUseOptions(source, node, chain, {
			host: { parentUse: true },
			onUsed: () => {
				used = true;
			},
		});
		const use = await actor.prepareItemUse(item.id, options);
		if (!use) return null;
		if (!node.freeOf.includes('action')) {
			actions += resolveCharacterItemActionCost(actor, item as never);
		}
		finishes.push(async () => {
			await use.finish();
			return used;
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
