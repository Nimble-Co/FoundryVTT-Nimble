import type { ActorTransformHolder } from '#utils/actorTransformation/currentActorTransform.js';
import type { UnusableReason } from '#utils/actorTransformation/unusableReason.js';
import type { PreparedUse } from './preparedUse.d.ts';

/** An item of the actor that a Use an Item step can use. */
export interface StepItem {
	id: string;
	uuid: string;
	name: string;
	img?: string | null;
	type: string;
	system?: { identifier?: string; tier?: number; school?: string };
	unusable?: UnusableReason | null;
	/** The compendium spell that the use casts from a copy, as the actor does not have it. */
	copyOf?: string;
}

/** The creature whose item has a Use an Item step. */
export interface StepActor extends ActorTransformHolder {
	items?: Iterable<StepItem>;
	rules?: unknown[];
	prepareItemUse?(id: string, options: object): Promise<PreparedUse | null>;
	/** Prepare a use of this item, also of a copy that the actor does not have. */
	prepareUseOf?(item: StepItem, options: object): Promise<PreparedUse | null>;
}

/** The item whose Use an Item step it is. */
export interface StepSource {
	uuid: string;
	name: string;
	type?: string;
	system?: unknown;
	actor: StepActor | null;
}
