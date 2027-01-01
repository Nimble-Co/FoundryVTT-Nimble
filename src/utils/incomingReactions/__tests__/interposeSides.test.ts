import { afterEach, describe, expect, it } from 'vitest';
import { collectRedirectCandidates } from '../incomingAttackModifiers.js';

const { FRIENDLY, NEUTRAL, SECRET } = CONST.TOKEN_DISPOSITIONS;
const SIZE = 100;
const globals = globalThis as unknown as { canvas: unknown; game: { combat: unknown } };
const saved = { canvas: globals.canvas, combat: globals.game.combat };

const grid = {
	isGridless: false,
	isSquare: true,
	size: SIZE,
	distance: 1,
	measurePath: ([a, b]: { i: number; j: number }[]) => ({ distance: Math.abs(a.j - b.j) }),
};

function makeToken(id: string, type: string, column: number, disposition: number) {
	return {
		actor: {
			uuid: `Actor.${id}`,
			type,
			name: id,
			rules: [],
			system: { attributes: { hp: { value: 10 } } },
		},
		document: {
			id,
			uuid: `Scene.s.Token.${id}`,
			hidden: false,
			x: column * SIZE,
			y: 0,
			width: 1,
			height: 1,
			disposition,
			parent: { grid },
			getOccupiedGridSpaceOffsets: (position: { x: number }) => [
				{ i: 0, j: Math.round(position.x / SIZE) },
			],
		},
		scene: { id: 's' },
	};
}

afterEach(() => {
	globals.canvas = saved.canvas;
	globals.game.combat = saved.combat;
});

describe('collectRedirectCandidates by token side', () => {
	it.each([
		['a Friendly NPC', FRIENDLY, ['Actor.hero']],
		['a Neutral NPC', NEUTRAL, []],
		['a Secret NPC', SECRET, []],
	])('when the target is %s next to a Friendly hero', (_name, disposition, expected) => {
		const target = makeToken('npc', 'npc', 0, disposition);
		const hero = makeToken('hero', 'character', 1, FRIENDLY);
		globals.canvas = { tokens: { placeables: [target, hero] } };
		globals.game.combat = null;

		const entries = collectRedirectCandidates(target as never);

		expect(entries.map((entry) => entry.actorUuid)).toEqual(expected);
	});
});
