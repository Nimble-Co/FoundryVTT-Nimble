import type { CompanionKind } from '../../models/actor/CompanionDataModel.js';

/** One companion a hero has linked, as the sheet reads it. */
export interface CompanionLike {
	uuid: string;
	id: string;
	name: string;
	img: string;
	/** null when the linked actor is not a companion: a pet built as a plain NPC, say. */
	kind: CompanionKind | null;
	level: string;
	hp: { value: number; max: number } | null;
	wounds: { value: number; max: number } | null;
	/** the linked actor is gone from the world, so the row offers only unlinking */
	missing: boolean;
	/** a token for this companion stands on the scene the hero is looking at */
	onScene: boolean;
}
