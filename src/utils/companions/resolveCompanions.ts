import { COMPANION_KINDS, type CompanionKind } from '../../models/actor/CompanionDataModel.js';
import type { CompanionLike } from './companionLike.js';
import { companionLinksOf } from './companionLinks.js';

interface LinkedActor {
	id?: string | null;
	name?: string | null;
	img?: string | null;
	type?: string;
	system?: Record<string, any>;
}

const kindOf = (actor: LinkedActor): CompanionKind | null => {
	const stored = actor.system?.details?.kind;
	return COMPANION_KINDS.includes(stored as CompanionKind) ? (stored as CompanionKind) : null;
};

const track = (source: Record<string, any> | undefined) =>
	source ? { value: Number(source.value ?? 0), max: Number(source.max ?? 0) } : null;

/** A linked companion with its actor gone from the world: the row can only unlink it. */
const missingCompanion = (uuid: string): CompanionLike => ({
	uuid,
	id: '',
	name: uuid,
	img: '',
	kind: null,
	level: '',
	hp: null,
	wounds: null,
	missing: true,
	onScene: false,
});

/**
 * The companions a hero has, resolved from the uuids on its flag.
 *
 * A link whose actor has been deleted still produces a row, so the hero can clear it: silently
 * dropping it would leave the flag holding a uuid nobody can see or remove.
 */
export default function resolveCompanions(
	actor: Parameters<typeof companionLinksOf>[0],
): CompanionLike[] {
	const placedActorIds = new Set(
		(canvas?.scene?.tokens ?? []).map((token: { actorId?: string | null }) => token.actorId ?? ''),
	);

	return companionLinksOf(actor).map((uuid) => {
		const linked = fromUuidSync(uuid) as LinkedActor | null;
		if (!linked) return missingCompanion(uuid);

		const attributes = linked.system?.attributes;
		return {
			uuid,
			id: linked.id ?? '',
			name: linked.name ?? '',
			img: linked.img ?? '',
			kind: kindOf(linked),
			level: String(linked.system?.details?.level ?? ''),
			hp: track(attributes?.hp),
			wounds: track(attributes?.wounds),
			missing: false,
			onScene: placedActorIds.has(linked.id ?? ''),
		};
	});
}
