import { SYSTEM_ID } from '#system';
import {
	type ActorTransformHolder,
	currentActorTransform,
} from '../actorTransformation/currentActorTransform.js';
import { shownItemName } from '../documents/shownItemName.js';
import { settledTokenImage } from '../tokens/settledTokenImage.js';

/** The flag of a card for the looks of the creatures that came on it in a Form. */
export const ACTOR_TRANSFORM_LOOKS_FLAG = 'formLooks';

/** A transformed creature, as it looked when it came on the card. */
export interface ActorTransformLookOnCard {
	uuid: string;
	name: string;
	/** Of a token only. */
	actorName?: string;
	/** Of a token only. */
	img?: string;
}

interface LookActor extends ActorTransformHolder {
	documentName?: string;
	name: string;
	_source: { name: string };
}

export interface LookToken {
	documentName?: string;
	uuid: string;
	name: string;
	overrides: { texture?: { src?: string } };
	_source: { name: string; texture: { src: string } };
	actor: LookActor | null;
}

type FlaggedCard = { flags?: object } | null | undefined;

const CREATURE_UUID = /(?:Scene\.\w+\.Token\.\w+\.)?Actor\.\w+|Scene\.\w+\.Token\.\w+/g;

function creaturesIn(data: object = {}): Set<string> {
	return new Set(JSON.stringify(data).match(CREATURE_UUID));
}

function find(uuid: string) {
	return fromUuidSync(uuid as never, { strict: false }) as LookActor | LookToken | null;
}

function isToken(found: LookActor | LookToken | null): found is LookToken {
	return found?.documentName === 'Token';
}

function isActorTransformed(found: LookActor | LookToken | null): boolean {
	const actor = isToken(found) ? found.actor : found;
	return actor?.documentName === 'Actor' && !!currentActorTransform(actor);
}

function storedLook(card: FlaggedCard, uuid: string): ActorTransformLookOnCard | undefined {
	return actorTransformLooksOf(card).find((look) => look.uuid === uuid);
}

export function actorTransformLooksOf(card: FlaggedCard): ActorTransformLookOnCard[] {
	const flags = card?.flags as Record<string, Record<string, unknown>> | undefined;
	return (
		(flags?.[SYSTEM_ID]?.[ACTOR_TRANSFORM_LOOKS_FLAG] as ActorTransformLookOnCard[] | undefined) ??
		[]
	);
}

/**
 * The looks to store on a card, for the transformed creatures that come on it. `added` is its new
 * data and `before` its data until now: a creature that is on the card already gets none.
 */
export function addedActorTransformLooks(
	added?: object,
	before?: object,
): ActorTransformLookOnCard[] {
	const known = creaturesIn(before);
	return [...creaturesIn(added)].flatMap((uuid) => {
		const found = known.has(uuid) ? null : find(uuid);
		if (!found || !isActorTransformed(found)) return [];
		const look = { uuid, name: found.name };
		if (!isToken(found)) return [look];
		return [{ ...look, actorName: found.actor?.name, img: settledTokenImage(found) }];
	});
}

/**
 * What a card shows for a token. A Form that starts or ends later does not change it: a creature
 * that came on the card in a Form keeps the look of the Form, and any other shows its own look.
 */
export function lookOnCard(
	card: FlaggedCard,
	token: LookToken,
): { actorName: string; img: string } {
	const stored = storedLook(card, token.uuid);
	if (stored) return { actorName: stored.actorName ?? '', img: stored.img ?? '' };
	const { actor, _source } = token;
	return actor && isActorTransformed(token)
		? { actorName: actor._source.name, img: _source.texture.src }
		: { actorName: actor?.name || token.name, img: settledTokenImage(token) };
}

/** The name that a card shows for a document. For a creature, the rule is that of `lookOnCard()`. */
export function nameOnCard(card: FlaggedCard, uuid: string | null | undefined): string {
	if (!uuid) return '';
	const stored = storedLook(card, uuid);
	if (stored) return stored.name;
	const found = find(uuid);
	if (!found || !isActorTransformed(found)) return shownItemName(found).trim();
	return found._source.name || ((found as LookToken).actor?._source.name ?? '');
}
