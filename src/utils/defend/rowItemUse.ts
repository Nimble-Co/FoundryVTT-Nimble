import type { DefendOptionPick } from '#types/defend.d.ts';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { PreparedUse } from '#types/preparedUse.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { currentActorTransform } from '../actorTransformation/currentActorTransform.js';
import { pickStepItem } from '../useItemStep/pickStepItem.js';
import { stepUseOptions } from '../useItemStep/stepUseOptions.js';
import { type FirstItem, givesActorTransform } from './firstItem.js';

/** The item a Defend Option row uses, with the player's choices made and nothing spent. */
export interface RowItemUse {
	/** The item it uses first, or null for the row's own item or no item. */
	item: FirstItem | null;
	/** Spend its costs and use it. Null when it was not used, else its card, if it has one. */
	finish(): Promise<{ card: ChatMessage | null } | null>;
}

/** How long a Form may take to start after its use, in ms. */
const ACTOR_TRANSFORM_WAIT = 5000;

/** The row's own cost pays for the item it uses first. */
const FIRST_ITEM: Pick<UseItemNode, 'freeOf' | 'noTempHp'> = {
	freeOf: ['action', 'uses'],
	noTempHp: false,
};

const NO_ITEM: RowItemUse = { item: null, finish: async () => null };

/** A Form starts after the card of its use, so wait until the hero is in it. */
async function actorTransformStarted(
	actor: Actor.Implementation,
	item: FirstItem,
): Promise<boolean> {
	const identifier = item.system?.identifier ?? '';
	const started = () => currentActorTransform(actor as never)?.identifier === identifier;
	for (let waited = 0; !started() && waited < ACTOR_TRANSFORM_WAIT; waited += 100) {
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return started();
}

type ItemUser = StepActor & {
	prepareItemUse(id: string, options: object): Promise<PreparedUse | null>;
};

/**
 * Open the window of the item that the row uses, before anything is spent: the item it uses first,
 * else its own item (a spell answers the attack card). Null when the player cancels or it is refused.
 */
export async function prepareRowItem(
	actor: Actor.Implementation,
	pick: DefendOptionPick,
	card: { id?: string | null },
): Promise<RowItemUse | null> {
	const { rule } = pick;
	const user = actor as unknown as ItemUser;
	if (rule.items.length > 0) {
		const source = { uuid: rule.parentDocument?.uuid ?? '', name: pick.label, actor: user };
		const item = (await pickStepItem(source, { items: rule.items }, [])) as FirstItem | null;
		if (!item) return null;
		// Its line goes on the attack card, which holds its result.
		const host = card.id ? { cardId: card.id } : undefined;
		const { options, used } = stepUseOptions(source, FIRST_ITEM, [source.uuid], { host });
		const use = await user.prepareItemUse(item.id, options);
		if (!use) return null;
		return {
			item,
			finish: async () => {
				const made = await use.finish();
				if (!used() || (givesActorTransform(item) && !(await actorTransformStarted(actor, item))))
					return null;
				return { card: made };
			},
		};
	}
	if (!rule.useItem) return NO_ITEM;
	const own = rule.item;
	if (!own?.id || own.actor !== actor) return null;
	const use = await user.prepareItemUse(own.id, card.id ? { answersCardId: card.id } : {});
	if (!use) return null;
	return {
		item: null,
		finish: async () => {
			const made = await use.finish();
			return made ? { card: made } : null;
		},
	};
}
