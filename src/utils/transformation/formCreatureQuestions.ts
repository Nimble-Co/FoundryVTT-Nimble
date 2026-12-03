import type { EffectNode } from '#types/effectTree.js';
import type { FormQuestion } from '#types/transformation.d.ts';
import type { ItemTransformation } from '../../models/activeEffect/nimbleEffectChoices.js';
import localize from '../localize.js';
import { flattenEffectsTree } from '../treeManipulation/flattenEffectsTree.js';
import { creatureRowInfo, type LeveledActor } from './creatureInfo.js';
import type { CreatureSystem } from './creatureStats.js';
import { formFeatureQuestion } from './formFeatureQuestion.js';
import { type FormCreatureChoiceOf, foundFormCreatures } from './foundFormCreatures.js';
import { type TransformationRefusal, transformationRefusal } from './transformationRefusal.js';

type TransformationChoices = FormCreatureChoiceOf & Partial<Pick<ItemTransformation, 'features'>>;

interface TransformationEffect {
	system?: { transformation?: TransformationChoices | null } | null;
}

interface EffectItem {
	name?: string | null;
	actor?:
		| (Parameters<typeof transformationRefusal>[0] & Parameters<typeof formFeatureQuestion>[0])
		| null;
	effects?: { get(id: string): TransformationEffect | undefined } | null;
	system?: unknown;
}

type SizedCreature = LeveledActor & {
	system: CreatureSystem & { attributes: { sizeCategory?: string } };
};

/** A transformation effect that a use applies; `onUser` when it goes on the user. */
interface AppliedTransformation {
	nodeId: string;
	choice: TransformationChoices;
	onUser: boolean;
}

const activationOf = ({ system }: EffectItem) =>
	(system as { activation?: { effects?: EffectNode[] } | null } | null | undefined)?.activation;

/** The transformation effects that a use of the item applies, by node. The effect can be on another item. */
async function transformationsOf(item: EffectItem): Promise<AppliedTransformation[]> {
	const found: AppliedTransformation[] = [];
	for (const node of flattenEffectsTree(activationOf(item)?.effects ?? [])) {
		if (node.type !== 'applyEffect' || !node.effectId) continue;
		const holder = node.effectItemUuid
			? ((await fromUuid(node.effectItemUuid as never)) as EffectItem | null)
			: item;
		const choice = holder?.effects?.get(node.effectId)?.system?.transformation;
		if (choice) found.push({ nodeId: node.id, choice, onUser: node.recipient === 'self' });
	}
	return found;
}

/** The creatures that a player can pick from, or why the use is refused. A Form with no creature has none. */
async function creatureOptions(
	choice: TransformationChoices,
): Promise<FormQuestion['options'] | TransformationRefusal> {
	if (choice.creatureChoice === 'none') return [];
	if (choice.creatureChoice === 'list' && !choice.creatures.length) return 'noCreatureToChoose';
	const found = await foundFormCreatures<SizedCreature>(choice);
	if (!found.length) return 'creatureNotFound';
	return found.map(({ ref, actor }) => ({
		...ref,
		info: creatureRowInfo(actor, actor.system.attributes?.sizeCategory ?? 'medium'),
	}));
}

/**
 * The creatures and the features that a player can pick from, or why the use is refused. A new
 * Form of the user ends its current one, which needs End transformation.
 */
async function questionOf(
	item: EffectItem,
	{ nodeId, choice, onUser }: AppliedTransformation,
): Promise<{ question: FormQuestion } | { refusal: TransformationRefusal }> {
	const changeRefusal =
		onUser && item.actor ? transformationRefusal(item.actor, undefined, { change: true }) : null;
	if (changeRefusal) return { refusal: changeRefusal };
	const options = await creatureOptions(choice);
	if (typeof options === 'string') return { refusal: options };
	const identifier =
		(item.system as { identifier?: string } | null | undefined)?.identifier?.trim() ?? '';
	const features = await formFeatureQuestion(item.actor, choice.features, { onUser, identifier });
	return { question: { nodeId, options, ...(features ? { features } : {}) } };
}

/**
 * The creature choices of a use of `item`, one for each transformation effect that it applies. When
 * a Form cannot start, it warns with the reason and gives null. Changes nothing.
 */
export async function formCreatureQuestions(item: EffectItem): Promise<FormQuestion[] | null> {
	const questions: FormQuestion[] = [];
	for (const transformation of await transformationsOf(item)) {
		const answer = await questionOf(item, transformation);
		if ('question' in answer) {
			questions.push(answer.question);
			continue;
		}
		ui.notifications?.warn(
			localize('NIMBLE.transformation.unusable.refused', {
				name: item.name ?? '',
				reason: localize(`NIMBLE.transformation.refusals.${answer.refusal}`),
			}),
		);
		return null;
	}
	return questions;
}
