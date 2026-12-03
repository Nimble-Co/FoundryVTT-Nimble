export interface FormEventRule {
	test(): boolean;
}

export interface EventActor {
	name?: string | null;
	rules?: readonly FormEventRule[];
}

/** The actor's rules whose conditions pass now: at an end, with the Form that ends. */
export function passingRules(actor: EventActor): FormEventRule[] {
	return (actor.rules ?? []).filter((rule) => rule.test());
}
