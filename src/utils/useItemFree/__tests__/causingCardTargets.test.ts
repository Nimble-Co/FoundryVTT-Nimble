import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { causingCardTargets } from '../causingCardTargets.js';

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const hero = { uuid: 'Actor.hero' };
const goblin = { uuid: 'Actor.goblin' };
const spellCard = {
	id: 'spell',
	speaker: { actor: 'hero' },
	system: { targets: ['Scene.s.Token.goblin', 'Scene.s.Token.orc'] },
};
const attackOnHero = {
	id: 'attack',
	speaker: { actor: 'goblin' },
	system: { targets: ['Scene.s.Token.hero'] },
};

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = { messages: globals.game.messages, speakerActor: globals.ChatMessage.getSpeakerActor };
	const cards = [spellCard, attackOnHero];
	globals.game.messages = { get: (id: string) => cards.find((card) => card.id === id) };
	globals.ChatMessage.getSpeakerActor = (speaker: { actor: string }) =>
		speaker.actor === 'hero' ? hero : goblin;
});

afterEach(() => {
	globals.game.messages = saved.messages;
	globals.ChatMessage.getSpeakerActor = saved.speakerActor;
});

describe('causingCardTargets', () => {
	it('gives the targets of the card of the same creature that set off the use', () => {
		expect(causingCardTargets({ host: { cardId: 'spell' } }, hero)).toEqual([
			'Scene.s.Token.goblin',
			'Scene.s.Token.orc',
		]);
	});

	it('gives none for a card of another creature, a use the user aimed, or a use with no card', () => {
		expect(causingCardTargets({ host: { cardId: 'attack' } }, hero)).toEqual([]);
		expect(causingCardTargets({ host: { cardId: 'spell' }, aimed: true }, hero)).toEqual([]);
		expect(causingCardTargets({ host: { parentUse: true } }, hero)).toEqual([]);
		expect(causingCardTargets({ host: { cardId: 'gone' } }, hero)).toEqual([]);
		expect(causingCardTargets(null, hero)).toEqual([]);
	});
});
