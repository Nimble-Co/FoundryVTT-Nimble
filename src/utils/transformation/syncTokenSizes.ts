import { keyedQueue } from '../keyedQueue.js';
import { currentForm, type FormHolder } from './currentForm.js';
import { nextTokenSize, type SizedToken } from './nextTokenSize.js';
import { resizedPlace } from './resizedPlace.js';
import { type MeasuredToken, resizedWaypoints } from './resizedWaypoints.js';
import { FORM_SIZE_OPTION, sameTokenSize, type TokenPlace, tokenSizeFlags } from './tokenSize.js';

interface SizedScene {
	updateEmbeddedDocuments(type: 'Token', updates: object[], options: object): Promise<unknown>;
}

interface SceneToken extends MeasuredToken, SizedToken {
	id: string;
	_source: SizedToken['_source'] & TokenPlace & { _movementHistory: TokenPlace[] };
	parent: MeasuredToken['parent'] & SizedScene;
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

/** Core sees a change of size as a move. It does not stop, record or undo a move that is an undo. */
async function writeTokenSizes(actor: ActorWithTokens): Promise<void> {
	const writes = new Map<SizedScene, SceneWrite>();
	for (const token of actor.getDependentTokens({ concreteOnly: true })) {
		const next = nextTokenSize(token, token.actor && currentForm(token.actor));
		if (!next) continue;
		const write = writes.get(token.parent) ?? { updates: [], movement: {} };
		writes.set(token.parent, write);
		const update = { _id: token.id, flags: tokenSizeFlags(token, next.stored) };
		if (sameTokenSize(next.size, token._source)) {
			write.updates.push(update);
			continue;
		}
		const { _movementHistory: path } = token._source;
		const place = resizedPlace(token, token._source, next.size);
		write.updates.push({
			...update,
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
