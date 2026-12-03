import type { EffectNode } from '#types/effectTree.js';
import type { ItemTransformation } from '../../models/activeEffect/nimbleEffectChoices.js';
import localize from '../localize.js';
import { flattenEffectsTree } from '../treeManipulation/flattenEffectsTree.js';

interface TransformationEffect {
	system?: { transformation?: Pick<ItemTransformation, 'creature'> | null } | null;
}

interface EffectItem {
	name?: string | null;
	effects?: { get(id: string): TransformationEffect | undefined } | null;
	system?: unknown;
}

const activationOf = ({ system }: EffectItem) =>
	(system as { activation?: { effects?: EffectNode[] } | null } | null | undefined)?.activation;

/** The transformation effects that a use of the item applies. The effect can be on another item. */
async function transformationsOf(
	item: EffectItem,
): Promise<Pick<ItemTransformation, 'creature'>[]> {
	const found: Pick<ItemTransformation, 'creature'>[] = [];
	for (const node of flattenEffectsTree(activationOf(item)?.effects ?? [])) {
		if (node.type !== 'applyEffect' || !node.effectId) continue;
		const holder = node.effectItemUuid
			? ((await fromUuid(node.effectItemUuid as never)) as EffectItem | null)
			: item;
		const transformation = holder?.effects?.get(node.effectId)?.system?.transformation;
		if (transformation) found.push(transformation);
	}
	return found;
}

/**
 * Refuses a use of `item` that would transform a creature into one that cannot be found, with
 * the reason. Gives true when it refused.
 */
export async function refuseMissingFormCreature(item: EffectItem): Promise<boolean> {
	for (const { creature } of await transformationsOf(item)) {
		if (creature?.uuid && (await fromUuid(creature.uuid as never))) continue;
		ui.notifications?.warn(
			localize('NIMBLE.transformation.unusable.refused', {
				name: item.name ?? '',
				reason: localize('NIMBLE.transformation.refusals.creatureNotFound'),
			}),
		);
		return true;
	}
	return false;
}
