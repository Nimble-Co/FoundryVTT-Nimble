/**
 * Foundry v14 can lose a write to the actor of an unlinked token: the write after the one that gave
 * the token its own data goes over it on the server. A token with own data from the start, or from
 * a forced replacement, keeps it.
 */

export interface DeltaToken {
	id: string | null;
	actorId: string | null;
	actorLink: boolean;
	_source: { delta?: object | null };
}

interface TokenScene {
	tokens: Iterable<DeltaToken>;
	updateEmbeddedDocuments(type: 'Token', updates: object[]): Promise<unknown>;
}

export function hasNoOwnDelta(token: DeltaToken): boolean {
	return !token.actorLink && !!token.actorId && !token._source.delta;
}

/** Gives each unlinked token with no own data empty own data, one write a scene. */
export async function giveOwnDeltas(scenes: Iterable<TokenScene>): Promise<void> {
	const { ForcedReplacement } = foundry.data.operators;
	for (const scene of scenes) {
		const updates = [...scene.tokens]
			.filter(hasNoOwnDelta)
			.map(({ id }) => ({ _id: id, delta: ForcedReplacement.create({ _id: id }) }));
		if (!updates.length) continue;
		try {
			await scene.updateEmbeddedDocuments('Token', updates);
		} catch (error) {
			console.error('Nimble | Could not give unlinked tokens their own data.', error);
		}
	}
}
