/** Every actor of the world: the world actors and the actors of unlinked tokens. */
export function* everyActor(): Generator<Actor> {
	const seen = new Set<Actor>();
	for (const actor of (game.actors ?? []) as Iterable<Actor>) {
		seen.add(actor);
		yield actor;
	}
	for (const scene of (game.scenes ?? []) as Iterable<Scene>) {
		for (const token of scene.tokens as Iterable<TokenDocument>) {
			if (token.actorLink) continue;
			const actor = token.actor as Actor | null;
			if (!actor || seen.has(actor)) continue;
			seen.add(actor);
			yield actor;
		}
	}
}
