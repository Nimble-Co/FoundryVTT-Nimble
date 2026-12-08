import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { cardToken } from '../../../tests/fixtures/cardToken.js';
import { lookOnCard } from '../../utils/chat/cardLook.js';
import { NimbleChatMessage } from '../chatMessage.js';

type Card = NimbleChatMessage & {
	updateSource: ReturnType<typeof vi.fn>;
	_preCreate(data: object, options: object, user: object): Promise<unknown>;
	_preUpdate(changes: object, options: object, user: object): Promise<unknown>;
};
type Lifecycle = { _preCreate?: unknown; _preUpdate?: unknown };

const TOKEN = 'Scene.s1.Token.t1';
const OTHER = 'Scene.s1.Token.t2';
const base = Object.getPrototypeOf(NimbleChatMessage.prototype) as Lifecycle;
const saved = { _preUpdate: base._preUpdate, _preCreate: base._preCreate };

const owlLook = { actorName: 'Tessa (Owl)', img: 'owl.webp' };
const ownLook = { actorName: 'Tessa', img: 'tessa.webp' };

const owl = (uuid = TOKEN) =>
	cardToken(uuid, { name: 'Scout', ...ownLook }, { name: 'Scout (Owl)', ...owlLook });

function newCard(targets: string[], options: { type?: string; flags?: object } = {}): Card {
	const { type = 'feature', flags = {} } = options;
	const system = { targets, activation: { effects: [] } };
	const data = { type, speaker: {}, flags, system };
	const card = new NimbleChatMessage(data as never) as unknown as Card;
	return Object.assign(card, { updateSource: vi.fn() });
}

/** The flags of a card that was made now, with these targets. */
async function flagsOfNew(targets: string[], type?: string): Promise<object> {
	const card = newCard(targets, { type });
	await card._preCreate({}, {}, {});
	const writes = card.updateSource.mock.calls.map(([write]) => write as { flags?: object });
	return Object.assign({}, ...writes.map(({ flags }) => flags ?? {}));
}

beforeAll(() => {
	base._preUpdate = async () => true;
	base._preCreate = async () => true;
});

afterAll(() => {
	base._preUpdate = saved._preUpdate;
	base._preCreate = saved._preCreate;
});

beforeEach(() => {
	vi.stubGlobal('fromUuidSync', (uuid: string) =>
		[TOKEN, OTHER].includes(uuid) ? owl(uuid) : null,
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('the looks that a card keeps', () => {
	it.each(['feature', 'movementTrigger'])(
		'are those of the transformed creatures on a new %s card',
		async (type) => {
			const card = { flags: await flagsOfNew([TOKEN], type) };

			expect(lookOnCard(card, owl())).toEqual(owlLook);
			expect(lookOnCard(card, owl(OTHER))).toEqual(ownLook);
		},
	);

	it('include that of a transformed creature that comes on the card later', async () => {
		const first = { uuid: OTHER, name: 'Rat', actorName: 'Rat', img: 'rat.webp' };
		const flags = { [SYSTEM_ID]: { formLooks: [first] } };
		const changes = { system: { targets: [TOKEN] }, flags: { [SYSTEM_ID]: { events: [] } } };

		await newCard([], { flags })._preUpdate(changes, {}, {});

		expect(lookOnCard(changes, owl())).toEqual(owlLook);
		expect(lookOnCard(changes, owl(OTHER))).toEqual({ actorName: 'Rat', img: 'rat.webp' });
		expect(changes.flags[SYSTEM_ID].events).toEqual([]);
	});

	it('do not change for a creature that was on the card before its Form', async () => {
		const changes = { system: { targets: [TOKEN] } };

		await newCard([TOKEN])._preUpdate(changes, {}, {});

		expect(changes).toEqual({ system: { targets: [TOKEN] } });
	});
});
