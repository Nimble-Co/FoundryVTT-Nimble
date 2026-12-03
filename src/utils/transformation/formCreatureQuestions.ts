import type { EffectNode } from '#types/effectTree.js';
import type { FormCreatureOption, FormQuestion } from '#types/transformation.d.ts';
import { creatureInfo, type LeveledActor } from '#view/components/transformation/creatureInfo.js';
import type {
	FormCreatureRef,
	ItemTransformation,
} from '../../models/activeEffect/nimbleEffectChoices.js';
import localize from '../localize.js';
import { flattenEffectsTree } from '../treeManipulation/flattenEffectsTree.js';
import type { TransformationRefusal } from './transformationRefusal.js';

type Choice = Pick<ItemTransformation, 'creatureChoice' | 'creature' | 'creatures'>;

interface TransformationEffect {
	system?: { transformation?: Choice | null } | null;
}

interface EffectItem {
	name?: string | null;
	effects?: { get(id: string): TransformationEffect | undefined } | null;
	system?: unknown;
}

type FoundCreature = LeveledActor & { system: { attributes?: { sizeCategory?: string } } };

const activationOf = ({ system }: EffectItem) =>
	(system as { activation?: { effects?: EffectNode[] } | null } | null | undefined)?.activation;

/** The transformation effects that a use of the item applies, by node. The effect can be on another item. */
async function transformationsOf(item: EffectItem): Promise<{ nodeId: string; choice: Choice }[]> {
	const found: { nodeId: string; choice: Choice }[] = [];
	for (const node of flattenEffectsTree(activationOf(item)?.effects ?? [])) {
		if (node.type !== 'applyEffect' || !node.effectId) continue;
		const holder = node.effectItemUuid
			? ((await fromUuid(node.effectItemUuid as never)) as EffectItem | null)
			: item;
		const choice = holder?.effects?.get(node.effectId)?.system?.transformation;
		if (choice) found.push({ nodeId: node.id, choice });
	}
	return found;
}

async function optionOf(ref: FormCreatureRef): Promise<FormCreatureOption | null> {
	const actor = ref.uuid ? ((await fromUuid(ref.uuid as never)) as FoundCreature | null) : null;
	if (!actor) return null;
	const size = actor.system.attributes?.sizeCategory ?? 'medium';
	return { ...ref, info: creatureInfo(actor, size) };
}

/** The creatures that a player can pick from, or why the use is refused. */
async function questionOf(
	nodeId: string,
	{ creatureChoice, creature, creatures }: Choice,
): Promise<FormQuestion | 'noCreatureToChoose' | TransformationRefusal> {
	if (creatureChoice === 'none') return { nodeId, options: [] };
	const refs = creatureChoice === 'list' ? creatures : creature ? [creature] : [];
	if (creatureChoice === 'list' && refs.length === 0) return 'noCreatureToChoose';
	const options = (await Promise.all(refs.map(optionOf))).filter((option) => option !== null);
	return options.length ? { nodeId, options } : 'creatureNotFound';
}

/**
 * The creature choices of a use of `item`, one for each transformation effect that it applies. A
 * Form with no creature gives no options. When a Form has no creature that can be found, it warns
 * with the reason and gives null. Changes nothing.
 */
export async function formCreatureQuestions(item: EffectItem): Promise<FormQuestion[] | null> {
	const questions: FormQuestion[] = [];
	for (const { nodeId, choice } of await transformationsOf(item)) {
		const question = await questionOf(nodeId, choice);
		if (typeof question === 'object') {
			questions.push(question);
			continue;
		}
		ui.notifications?.warn(
			localize('NIMBLE.transformation.unusable.refused', {
				name: item.name ?? '',
				reason: localize(`NIMBLE.transformation.refusals.${question}`),
			}),
		);
		return null;
	}
	return questions;
}
