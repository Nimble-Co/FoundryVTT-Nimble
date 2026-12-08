import { keyedQueue } from '../keyedQueue.js';
import { type ActorTransformHolder, currentActorTransform } from './currentActorTransform.js';
import { nextTokenSize, type SizedToken } from './nextTokenSize.js';
import { type PlacedToken, resizedPlace } from './resizedPlace.js';
import { resizedWaypoints } from './resizedWaypoints.js';
import {
	ACTOR_TRANSFORM_SIZE_OPTION,
	type Point,
	type StoredTokenSize,
	sameTokenSize,
	storedTokenSize,
	type TokenPlace,
	type TokenSize,
	tokenSizeFlags,
} from './tokenSize.js';

interface SizedScene {
	updateEmbeddedDocuments(type: 'Token', updates: object[], options: object): Promise<unknown>;
}

export interface SceneToken extends PlacedToken, SizedToken {
	id: string;
	_source: SizedToken['_source'] & TokenPlace & { _movementHistory: TokenPlace[] };
	parent: PlacedToken['parent'] & SizedScene;
	actor: ActorTransformHolder | null;
}

export interface ActorWithTokens {
	/** The actor of an unlinked token has the id of its base actor. */
	id: string | null;
	getDependentTokens(options: { concreteOnly: true }): SceneToken[];
}

interface SceneWrite {
	updates: object[];
	movement: Record<string, object>;
}

/**
 * The ids of actors whose Form another user changes in this step. The client of that user also writes
 * the size of a token whose actor core loads because of it.
 */
export const changedByOthers = new Set<string>();

const actors = keyedQueue();

/**
 * Gives each token of the actor the size of its Form, or its own size back. It sets sizes, so it can
 * run again. A base actor and its tokens wait for each other.
 */
export function syncTokenSizes(actor: ActorWithTokens): Promise<void> {
	return actors.run(String(actor.id), () => writeTokenSizes(actor));
}

const pointOf = ({ x, y }: Point): Point => ({ x, y });

/** The own place of a token that is still where the Form put it. A token that moved has none. */
function ownPlace(token: SceneToken): Point | null {
	const places = storedTokenSize(token)?.places;
	const { x, y } = token._source;
	return places && x === places.given.x && y === places.given.y ? places.own : null;
}

/** At the end, a token that the Form put somewhere and that is still there goes back to its own place. */
function nextPlace(token: SceneToken, size: TokenSize, stored: StoredTokenSize | null): TokenPlace {
	const own = stored ? null : ownPlace(token);
	if (own) return { ...size, shape: token._source.shape, ...own };
	return resizedPlace(token, token._source, size);
}

/** Core sees a change of size as a move. It does not stop, record or undo a move that is an undo. */
async function writeTokenSizes(actor: ActorWithTokens): Promise<void> {
	const writes = new Map<SizedScene, SceneWrite>();
	for (const token of actor.getDependentTokens({ concreteOnly: true })) {
		const next = nextTokenSize(token, token.actor && currentActorTransform(token.actor));
		if (!next) continue;
		const write = writes.get(token.parent) ?? { updates: [], movement: {} };
		writes.set(token.parent, write);
		if (sameTokenSize(next.size, token._source)) {
			write.updates.push({ _id: token.id, flags: tokenSizeFlags(token, next.stored) });
			continue;
		}
		const { _movementHistory: path } = token._source;
		const place = nextPlace(token, next.size, next.stored);
		const own = storedTokenSize(token) ? ownPlace(token) : pointOf(token._source);
		const stored = next.stored && {
			...next.stored,
			...(own && { places: { own, given: pointOf(place) } }),
		};
		write.updates.push({
			_id: token.id,
			flags: tokenSizeFlags(token, stored),
			_movementHistory: resizedWaypoints(token, path, token._source, place),
		});
		write.movement[token.id] = {
			waypoints: [{ ...place, action: 'displace' }],
			method: 'undo',
		};
	}
	for (const [scene, { updates, movement }] of writes) {
		await scene.updateEmbeddedDocuments('Token', updates, {
			isUndo: true,
			movement,
			[ACTOR_TRANSFORM_SIZE_OPTION]: true,
		});
	}
}
