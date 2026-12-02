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

/** The transformation effects that a use of the item applies. */
function transformationsOf(item: EffectItem): Pick<ItemTransformation, 'creature'>[] {
	return flattenEffectsTree(activationOf(item)?.effects ?? []).flatMap((node) => {
		if (node.type !== 'applyEffect' || !node.effectId) return [];
		const holder = node.effectItemUuid
			? (fromUuidSync(node.effectItemUuid as never, { strict: false }) as EffectItem | null)
			: item;
		const transformation = holder?.effects?.get(node.effectId)?.system?.transformation;
		return transformation ? [transformation] : [];
	});
}

/**
 * Refuses a use of `item` that would transform a creature into one that cannot be found, with
 * the reason. Gives true when it refused.
 */
export async function refuseMissingFormCreature(item: EffectItem): Promise<boolean> {
	for (const { creature } of transformationsOf(item)) {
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
