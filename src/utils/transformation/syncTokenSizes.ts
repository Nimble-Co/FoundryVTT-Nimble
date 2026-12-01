import { currentForm, type FormHolder } from './currentForm.js';
import { nextTokenSize } from './nextTokenSize.js';
import { type PlacedToken, resizedPlace } from './resizedPlace.js';
import { sameTokenSize, storeTokenSize, type TokenPlace } from './tokenSize.js';

interface SizedScene {
	updateEmbeddedDocuments(type: 'Token', updates: object[], options: object): Promise<unknown>;
}

interface SizedToken extends PlacedToken {
	id: string;
	_source: TokenPlace & { flags: object };
	parent: PlacedToken['parent'] & SizedScene;
	actor: FormHolder | null;
}

export interface ActorWithTokens {
	getDependentTokens(options: { concreteOnly: true }): SizedToken[];
}

interface SceneWrite {
	updates: object[];
	movement: Record<string, object>;
}

/**
 * Gives each token of the actor the size of its Form, or its own size back. It sets sizes, so it can
 * run again. As an undo, a change is not a move for core: it has no walls, no record and no undo.
 */
export async function syncTokenSizes(actor: ActorWithTokens): Promise<void> {
	const writes = new Map<SizedScene, SceneWrite>();
	for (const token of actor.getDependentTokens({ concreteOnly: true })) {
		const next = nextTokenSize(token, token.actor && currentForm(token.actor));
		if (!next) continue;
		const write = writes.get(token.parent) ?? { updates: [], movement: {} };
		writes.set(token.parent, write);
		write.updates.push({ _id: token.id, flags: storeTokenSize(token, next.stored) });
		if (sameTokenSize(next.size, token._source)) continue;
		const place = resizedPlace(token, token._source, next.size);
		write.movement[token.id] = {
			waypoints: [{ ...place, action: 'displace' }],
			method: 'undo',
		};
	}
	for (const [scene, { updates, movement }] of writes) {
		await scene.updateEmbeddedDocuments('Token', updates, { isUndo: true, movement });
	}
}
