import type { DefendOptionPick } from '#types/defend.d.ts';
import type { UseItemNode } from '#types/effectTree.d.ts';
import type { PreparedUse } from '#types/preparedUse.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { SIZE_TO_TOKEN_DIMENSIONS } from '../../import/nimbleNexus/constants.js';
import { LOOK_ONLY_NUMBERS } from '../../models/activeEffect/nimbleEffectChoices.js';
import { areWithinSpaces } from '../tokens/tokenAdjacency.js';
import { type PlacedToken, resizedPlace } from '../transformation/resizedPlace.js';
import type { TokenPlace, TokenSize } from '../transformation/tokenSize.js';
import { pickStepItem } from '../useItemStep/pickStepItem.js';
import { stepUseOptions } from '../useItemStep/stepUseOptions.js';
import type { FirstItem } from './firstItem.js';

/** The item a Defend Option row uses, with the player's choices made and nothing spent. */
export interface RowItemUse {
	/** The item it uses first, or null for the row's own item or no item. */
	item: FirstItem | null;
	/** Spend its costs and use it. Null when it was not used. */
	finish(): Promise<ChatMessage | null>;
}

/** The row's own cost pays for the item it uses first. */
const FIRST_ITEM: Pick<UseItemNode, 'freeOf' | 'noTempHp'> = {
	freeOf: ['action', 'uses'],
	noTempHp: false,
};

const NO_ITEM: RowItemUse = { item: null, finish: async () => null };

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
		const { options } = stepUseOptions(source, FIRST_ITEM, [source.uuid]);
		const use = await user.prepareItemUse(item.id, options);
		return use ? { item, finish: () => use.finish() } : null;
	}
	if (!rule.useItem) return NO_ITEM;
	const own = rule.item;
	if (!own?.id || own.actor !== actor) return null;
	const use = await user.prepareItemUse(own.id, card.id ? { answersCardId: card.id } : {});
	return use ? { item: null, finish: () => use.finish() } : null;
}

interface FormTransformation {
	creatureChoice?: string;
	none?: { size?: string } | null;
	numbers?: { size?: string } | null;
}

/** The token size of the Form the item starts, when the item says it. Null keeps the current size. */
export function formSizeOf(item: FirstItem | null): TokenSize | null {
	for (const effect of item?.effects ?? []) {
		const form = (effect.system as { transformation?: FormTransformation | null } | null)
			?.transformation;
		if (!form) continue;
		const size = { ...LOOK_ONLY_NUMBERS, ...form.numbers }.size;
		const dimensions =
			form.creatureChoice === 'none' && size === 'form'
				? SIZE_TO_TOKEN_DIMENSIONS[form.none?.size ?? '']
				: null;
		return dimensions ? { ...dimensions, depth: 1 } : null;
	}
	return null;
}

type MeasuredToken = PlacedToken & { id: string | null; _source: TokenPlace; object?: unknown };

/**
 * The hero's token reaches the ally within `spaces`, with the size of the Form that the item starts.
 * A token that is not on the canvas is not measured.
 */
export function reachesWithForm(
	entry: { tokenUuid: string | null; targetTokenUuid: string | null },
	spaces: number,
	item: FirstItem | null,
): boolean {
	const tokenOf = (uuid: string | null) =>
		uuid ? (fromUuidSync(uuid as never) as MeasuredToken | null) : null;
	const hero = tokenOf(entry.tokenUuid);
	const ally = tokenOf(entry.targetTokenUuid);
	if (!hero?.object || !ally?.object) return true;
	const size = formSizeOf(item);
	const overrides =
		size && hero.id ? new Map([[hero.id, resizedPlace(hero, hero._source, size)]]) : undefined;
	return areWithinSpaces(
		hero.object as Token.Implementation,
		ally.object as Token.Implementation,
		spaces,
		overrides,
	);
}
