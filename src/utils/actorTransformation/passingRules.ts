export interface ActorTransformEventRule {
	test(): boolean;
}

export interface EventActor {
	name?: string | null;
	rules?: readonly ActorTransformEventRule[];
}

/** The actor's rules whose conditions pass now: at an end, with the Form that ends. */
export function passingRules(actor: EventActor): ActorTransformEventRule[] {
	return (actor.rules ?? []).filter((rule) => rule.test());
}
