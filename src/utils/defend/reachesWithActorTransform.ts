import { SIZE_TO_TOKEN_DIMENSIONS } from '../../import/nimbleNexus/constants.js';
import { LOOK_ONLY_NUMBERS } from '../../models/activeEffect/nimbleEffectChoices.js';
import { type PlacedToken, resizedPlace } from '../actorTransformation/resizedPlace.js';
import type { TokenPlace, TokenSize } from '../actorTransformation/tokenSize.js';
import { areWithinSpaces } from '../tokens/tokenAdjacency.js';
import type { FirstItem } from './firstItem.js';

interface ActorTransformationData {
	creatureChoice?: string;
	none?: { size?: string } | null;
	numbers?: { size?: string } | null;
}

/** The token size of the Form the item starts, when the item says it. Null keeps the current size. */
function actorTransformSizeOf(item: FirstItem): TokenSize | null {
	for (const effect of item.effects ?? []) {
		const form = (effect.system as { transformation?: ActorTransformationData | null } | null)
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

type SizedDocument = PlacedToken & { id: string | null; _source: TokenPlace };

/**
 * The hero's token reaches the ally within `spaces` after it uses one of `items`: with the size of the
 * Form that the item starts, else with its size now.
 */
export function reachesWithActorTransform(
	hero: Token.Implementation,
	ally: Token.Implementation,
	spaces: number,
	items: readonly FirstItem[],
): boolean {
	const document = hero.document as unknown as SizedDocument;
	const sizes = items.length ? items.map(actorTransformSizeOf) : [null];
	return sizes.some((size) => {
		const overrides =
			size && document.id
				? new Map([[document.id, resizedPlace(document, document._source, size)]])
				: undefined;
		return areWithinSpaces(hero, ally, spaces, overrides);
	});
}
