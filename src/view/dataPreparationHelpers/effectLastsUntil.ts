import { heldActorOf } from '#utils/actor/heldActor.js';
import { shownItemName } from '#utils/documents/shownItemName.js';
import {
	type CoreDurationUnits,
	describeLastsUntil,
	holderReader,
	usedUpOf,
} from '#utils/lastsUntil/describeLastsUntil.js';
import { escapeDcOfEffect, hasEscape } from '#utils/lastsUntil/escapeEffect.js';
import type { Moment } from '#utils/lastsUntil/momentReached.js';
import localize from '#utils/localize.js';

export interface LastsUntilEffect {
	origin?: string | null;
	flags?: Record<string, Record<string, unknown> | undefined>;
	system?: unknown;
	duration?: { value?: number | null; units?: string | null } | null;
	_source?: { duration?: { value?: number | null; units?: string | null } | null };
}

interface Creature {
	uuid?: string | null;
	name?: string | null;
	type?: string;
	system?: unknown;
}

/** The creature in the effect's origin: the actor, or the actor of the item. */
export function sourceCreature(effect: LastsUntilEffect): Creature | null {
	if (!effect.origin) return null;
	const document = fromUuidSync(effect.origin as never, { strict: false }) as
		| (Creature & { documentName?: string; actor?: Creature | null })
		| null;
	if (!document) return null;
	return document.documentName === 'Actor' ? document : (document.actor ?? null);
}

/** The name of the document in the effect's origin: the item, or the creature. A player sees an unidentified object's unidentified name. */
export function originName(effect: LastsUntilEffect): string {
	if (!effect.origin) return '';
	const document = fromUuidSync(effect.origin as never, { strict: false }) as Creature | null;
	return game.user?.isGM ? (document?.name ?? '') : shownItemName(document);
}

function coreDurationOf(
	effect: LastsUntilEffect,
): Partial<Record<CoreDurationUnits, number>> | null {
	const duration = effect._source?.duration ?? effect.duration;
	const value = Number(duration?.value);
	const units = duration?.units as CoreDurationUnits | undefined;
	if (!units || !Number.isFinite(value) || value <= 0) return null;
	return { [units]: value };
}

/** The user owns the effect, it is on the actor itself, and it has an Escape. */
export function escapeOf(effect: {
	isOwner?: boolean;
	origin?: string | null;
	system?: unknown;
	parent?: unknown;
}): { dc: number | null } | null {
	const holder = effect.parent as
		| { documentName?: string; type: string; getRollData(): Record<string, unknown> }
		| null
		| undefined;
	if (!effect.isOwner || !hasEscape(effect.system as never) || holder?.documentName !== 'Actor')
		return null;
	return { dc: escapeDcOfEffect(effect, holder) };
}

/** How long the effect lasts, as its holder reads it: "Until Goblin Boss drops to 0 HP". */
export function effectLastsUntil(effect: LastsUntilEffect, holder: Creature | null): string {
	const system = (effect.system ?? {}) as {
		lastsUntil?: Moment[];
		escape?: { dc?: string; noDc?: boolean };
	};
	const source = sourceCreature(effect);
	const sourceName = source && source.uuid !== holder?.uuid ? (source.name ?? null) : null;
	const held = heldActorOf(effect);
	return describeLastsUntil({
		moments: system.lastsUntil ?? [],
		usedUp: usedUpOf(system),
		coreDuration: coreDurationOf(effect),
		escape: hasEscape(system),
		reader: holderReader(sourceName, held?.name ?? null),
		localize,
		format: localize,
	});
}
