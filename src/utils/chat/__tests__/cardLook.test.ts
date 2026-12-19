import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { cardToken } from '../../../../tests/fixtures/cardToken.js';
import { unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.ts';
import {
	ACTOR_TRANSFORM_LOOKS_FLAG,
	addedActorTransformLooks,
	lookOnCard,
	nameOnCard,
} from '../cardLook.js';

const TESSA = 'Actor.tessa';
const SCOUT = 'Scene.s1.Token.t1';
const GOBLIN = 'Scene.s1.Token.t2.Actor.goblin';

const tessa = { actorName: 'Tessa', name: 'Scout', img: 'tokens/tessa.webp' };
const owl = { actorName: 'Tessa (Owl)', name: 'Scout (Owl)', img: 'tokens/owl.webp' };

const transformed = () => cardToken(SCOUT, tessa, owl);
const normal = (own = tessa) => cardToken(SCOUT, own);

let world: Record<string, object> = {};

/** Put Tessa in the world: her token, her actor, and an item of hers. */
function enter(token: ReturnType<typeof cardToken>) {
	const item = { documentName: 'Item', name: ' Bow ', actor: token.actor };
	world = { [SCOUT]: token, [TESSA]: token.actor, 'Actor.tessa.Item.bow': item };
}

const cardWith = (looks: object[]) => ({
	flags: { [SYSTEM_ID]: { [ACTOR_TRANSFORM_LOOKS_FLAG]: looks } },
});
const cardFromBefore = () => cardWith([]);
function cardFromActorTransform() {
	enter(transformed());
	return cardWith(addedActorTransformLooks({ targets: [SCOUT], offers: [{ to: TESSA }] }));
}

beforeEach(() => {
	enter(normal());
	vi.stubGlobal('fromUuidSync', (uuid: string) => world[uuid] ?? null);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

describe('the look of a token on a card', () => {
	it('is the look that it has now, when it is not transformed', () => {
		const renamed = { actorName: 'Tess', name: 'Guard', img: 'tokens/guard.webp' };
		const { actorName, img } = renamed;

		expect(lookOnCard(cardFromBefore(), normal(renamed))).toEqual({ actorName, img });
	});

	it('has the own image while the token still animates back from its Form', () => {
		const token = { ...normal(), texture: { src: owl.img } };

		expect(lookOnCard(cardFromBefore(), token).img).toBe(tessa.img);
	});

	it('stays its own look when it transforms after it came on the card', () => {
		const { actorName, img } = tessa;

		expect(lookOnCard(cardFromBefore(), transformed())).toEqual({ actorName, img });
		expect(lookOnCard(undefined, transformed())).toEqual({ actorName, img });
	});

	it('stays the look of the Form that it came on the card in', () => {
		const card = cardFromActorTransform();

		expect(lookOnCard(card, transformed())).toMatchObject({ actorName: 'Tessa (Owl)' });
		expect(lookOnCard(card, normal())).toMatchObject({
			actorName: 'Tessa (Owl)',
			img: 'tokens/owl.webp',
		});
	});

	it('has the name of the token when it has no actor', () => {
		const look = lookOnCard(cardFromBefore(), { ...normal(), actor: null });

		expect(look.actorName).toBe('Scout');
	});
});

describe('the name on a card', () => {
	it('is the name now, when the creature is not transformed', () => {
		enter(normal({ ...tessa, actorName: 'Tess', name: 'Guard' }));

		expect(nameOnCard(cardFromBefore(), SCOUT)).toBe('Guard');
		expect(nameOnCard(cardFromBefore(), TESSA)).toBe('Tess');
	});

	it('stays its own name when it transforms after it came on the card', () => {
		enter(transformed());

		expect(nameOnCard(cardFromBefore(), SCOUT)).toBe('Scout');
		expect(nameOnCard(cardFromBefore(), TESSA)).toBe('Tessa');
	});

	it('is the name of the actor for a transformed token with no name', () => {
		const token = transformed();
		token._source.name = '';
		enter(token);

		expect(nameOnCard(cardFromBefore(), SCOUT)).toBe('Tessa');
	});

	it('stays the name of the Form that it came on the card in', () => {
		const card = cardFromActorTransform();
		enter(normal());

		expect(nameOnCard(card, SCOUT)).toBe('Scout (Owl)');
		expect(nameOnCard(card, TESSA)).toBe('Tessa (Owl)');
	});

	it('is the name of the item itself for an item, also during a Form', () => {
		const card = cardFromActorTransform();

		expect(nameOnCard(card, 'Actor.tessa.Item.bow')).toBe('Bow');
	});

	it('is the unidentified name of an unidentified object', () => {
		world['Actor.tessa.Item.ring'] = unidentifiedRing();

		expect(nameOnCard(cardFromBefore(), 'Actor.tessa.Item.ring')).toBe('Plain Ring');
	});

	it('is empty when there is no document', () => {
		expect(nameOnCard(cardFromBefore(), 'Scene.s1.Token.gone')).toBe('');
		expect(nameOnCard(cardFromBefore(), null)).toBe('');
	});
});

describe('the looks that a card gets', () => {
	it('are those of each transformed creature that its data names', () => {
		const goblin = { ...transformed().actor, uuid: GOBLIN, name: 'Rat' };
		enter(transformed());
		world[GOBLIN] = goblin;
		const data = {
			targets: [SCOUT],
			offers: [{ actorUuid: GOBLIN }],
			itemUuid: 'Actor.tessa.Item.bow',
		};

		expect(addedActorTransformLooks(data)).toEqual([
			{ uuid: SCOUT, ...owl },
			{ uuid: GOBLIN, name: 'Rat' },
			{ uuid: TESSA, name: 'Tessa (Owl)' },
		]);
	});

	it('are none for a creature that is not transformed, or that does not exist', () => {
		const gone = 'Compendium.nimble.nimble-monsters.Actor.owl';

		expect(addedActorTransformLooks({ targets: [SCOUT, TESSA, gone] })).toEqual([]);
	});

	it('are none for a creature that the card has already', () => {
		enter(transformed());

		expect(addedActorTransformLooks({ targets: [SCOUT, 'x'] }, { targets: [SCOUT] })).toEqual([]);
		expect(addedActorTransformLooks(undefined, { targets: [] })).toEqual([]);
	});
});
