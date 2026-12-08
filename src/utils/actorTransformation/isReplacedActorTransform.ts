interface StoredEffect {
	_id: string;
	disabled?: boolean;
	duration?: { expired?: boolean };
	system?: { form?: object | null };
}

interface ActorEffect {
	id: string | null;
	parent: { token?: { _source: { delta?: { effects?: StoredEffect[] } | null } } | null } | null;
}

/**
 * A token of an unlinked actor has its own Form, so the Form of the base actor does nothing there.
 * This reads the stored data, because core may still be making the actor of the token.
 */
export function isReplacedActorTransform({ id, parent }: ActorEffect): boolean {
	const own = parent?.token?._source.delta?.effects ?? [];
	if (own.some(({ _id }) => _id === id)) return false;
	return own.some(
		({ disabled, duration, system }) => !disabled && !duration?.expired && !!system?.form,
	);
}
