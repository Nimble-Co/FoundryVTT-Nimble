import { SYSTEM_ID } from '#system';
import { itemIdentifier } from '#utils/documents/identifierFromName.js';
import { CASTER_SAVE_FLAG, type CasterSave } from '#utils/spell/casterTarget.js';

/** The save step of a card that asked for a save: on the save card it made. */
export interface AskedBy {
	cardId: string;
	nodeId: string;
	/** The token that was asked to save, when the card knows it. */
	tokenUuid?: string;
}

interface FlaggedCard {
	id?: string | null;
	flags?: Record<string, unknown>;
}

const flagsOf = (card: FlaggedCard | null | undefined) =>
	(card?.flags?.[SYSTEM_ID] ?? {}) as {
		itemUuid?: string;
		askedBy?: AskedBy;
		[CASTER_SAVE_FLAG]?: CasterSave;
	};

/** The item of the card as a tag: its Identifier. */
function itemTag(card: FlaggedCard): string {
	const uuid = flagsOf(card).itemUuid;
	const item = uuid
		? (fromUuidSync(uuid as never, { strict: false }) as {
				name?: string | null;
				system?: { identifier?: string };
			} | null)
		: null;
	return itemIdentifier(item?.system?.identifier, item?.name ?? '');
}

/** The roll mode of the caster's save from their own cast, when the card put them in its targets. */
function casterRollMode(card: FlaggedCard, tokenUuid: string | null | undefined): number {
	const caster = flagsOf(card)[CASTER_SAVE_FLAG];
	return tokenUuid && caster?.tokenUuid === tokenUuid ? caster.rollMode : 0;
}

/**
 * The roll options of a save from a card's save step: the card, the step it answers and the token
 * that saves, the tags `save:from` and `save:from:<item>`, and the roll mode of a caster that the
 * card put in its targets.
 */
export function saveFromCardOptions(
	card: FlaggedCard,
	nodeId: string,
	tokenUuid?: string | null,
): { cardFlags?: { askedBy: AskedBy }; rollTags: string[]; rollModeModifier?: number } {
	const tag = itemTag(card);
	const asked: AskedBy | null = card.id
		? { cardId: card.id, nodeId, ...(tokenUuid ? { tokenUuid } : {}) }
		: null;
	const rollMode = casterRollMode(card, tokenUuid);
	return {
		...(asked ? { cardFlags: { askedBy: asked } } : {}),
		rollTags: ['save:from', ...(tag ? [`save:from:${tag}`] : [])],
		...(rollMode ? { rollModeModifier: rollMode } : {}),
	};
}

/** The save step a save card answers, or null for a save that no card asked for. */
export function askedByOf(saveCard: FlaggedCard | null | undefined): AskedBy | null {
	const asked = flagsOf(saveCard).askedBy;
	return asked?.cardId && asked.nodeId ? asked : null;
}
