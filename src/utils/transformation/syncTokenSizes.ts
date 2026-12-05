import { keyedQueue } from '../keyedQueue.js';
import { currentForm, type FormHolder } from './currentForm.js';
import { nextTokenSize, type SizedToken } from './nextTokenSize.js';
import { type PlacedToken, resizedPlace } from './resizedPlace.js';
import { resizedWaypoints } from './resizedWaypoints.js';
import {
	FORM_SIZE_OPTION,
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

interface SceneToken extends PlacedToken, SizedToken {
	id: string;
	_source: SizedToken['_source'] & TokenPlace & { _movementHistory: TokenPlace[] };
	parent: PlacedToken['parent'] & SizedScene;
	actor: FormHolder | null;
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

/** At the end, a token that the Form put somewhere and that is still there goes back to its own place. */
function nextPlace(token: SceneToken, size: TokenSize, stored: StoredTokenSize | null): TokenPlace {
	const places = storedTokenSize(token)?.places;
	const { _source: source } = token;
	if (!stored && places && source.x === places.given.x && source.y === places.given.y) {
		return { ...size, shape: source.shape, ...places.own };
	}
	return resizedPlace(token, source, size);
}

/** Core sees a change of size as a move. It does not stop, record or undo a move that is an undo. */
async function writeTokenSizes(actor: ActorWithTokens): Promise<void> {
	const writes = new Map<SizedScene, SceneWrite>();
	for (const token of actor.getDependentTokens({ concreteOnly: true })) {
		const next = nextTokenSize(token, token.actor && currentForm(token.actor));
		if (!next) continue;
		const write = writes.get(token.parent) ?? { updates: [], movement: {} };
		writes.set(token.parent, write);
		if (sameTokenSize(next.size, token._source)) {
			write.updates.push({ _id: token.id, flags: tokenSizeFlags(token, next.stored) });
			continue;
		}
		const { _movementHistory: path } = token._source;
		const place = nextPlace(token, next.size, next.stored);
		const stored = next.stored && {
			...next.stored,
			places: {
				own: storedTokenSize(token)?.places?.own ?? pointOf(token._source),
				given: pointOf(place),
			},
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
			[FORM_SIZE_OPTION]: true,
		});
	}
}
