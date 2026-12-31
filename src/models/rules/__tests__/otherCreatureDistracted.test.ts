import { describe, expect, it, vi } from 'vitest';
import { ruleOtherCreatureMatches } from '../_otherCreatureMatches.js';

const { FRIENDLY, HOSTILE, NEUTRAL } = CONST.TOKEN_DISPOSITIONS;
const SIZE = 100;
const DISTRACTED = { $and: ['target:distracted'] };

function makeScene() {
	const measurePath = vi.fn(([a, b]: { i: number; j: number }[]) => ({
		distance: Math.abs(a.j - b.j),
	}));
	const scene = {
		grid: { isGridless: false, isSquare: true, size: SIZE, distance: 1, measurePath },
		tokens: [] as unknown[],
	};
	const add = (id: string, column: number, disposition: number, tags: string[] = []) => {
		const actor = {
			uuid: `Actor.${id}`,
			statuses: new Set<string>(),
			getDomain: () => new Set<string>(),
			getFlag: () => undefined,
			getTargetDomain: () => new Set(tags),
			getActiveTokens: () => [token],
		};
		const token = {
			id,
			x: column * SIZE,
			y: 0,
			width: 1,
			height: 1,
			disposition,
			actor,
			parent: scene,
			getOccupiedGridSpaceOffsets: (position: { x: number }) => [
				{ i: 0, j: Math.round(position.x / SIZE) },
			],
		};
		scene.tokens.push(token);
		return actor;
	};
	return { add, measurePath };
}

const matches = (owner: unknown, other: unknown, predicate: object = DISTRACTED) =>
	ruleOtherCreatureMatches(
		{ actor: owner, parentDomain: new Set() },
		predicate as never,
		other as never,
	);

describe('target:distracted on the other creature', () => {
	it.each([
		['a Friendly NPC', FRIENDLY, true],
		['a Neutral NPC', NEUTRAL, false],
	])('with %s next to it', (_name, disposition, expected) => {
		const { add } = makeScene();
		const cheat = add('cheat', 0, FRIENDLY);
		const goblin = add('goblin', 5, HOSTILE);
		add('npc', 6, disposition);

		expect(matches(cheat, goblin)).toBe(expected);
	});

	it('passes with the condition set by hand and no ally next to it', () => {
		const { add } = makeScene();
		const cheat = add('cheat', 0, FRIENDLY);
		const goblin = add('goblin', 5, HOSTILE, ['target:distracted']);

		expect(matches(cheat, goblin)).toBe(true);
	});

	it('does not count the owner next to it, and passes once an ally is there too', () => {
		const { add } = makeScene();
		const goblin = add('goblin', 1, HOSTILE);
		const cheat = add('cheat', 0, FRIENDLY);
		expect(matches(cheat, goblin)).toBe(false);

		add('fighter', 2, FRIENDLY);
		expect(matches(cheat, goblin)).toBe(true);
	});

	it('fails when the other creature or the owner has no token on the scene', () => {
		const { add } = makeScene();
		const cheat = add('cheat', 0, FRIENDLY);
		add('npc', 6, FRIENDLY);
		const goblin = { ...add('goblin', 5, HOSTILE), getActiveTokens: () => [] };

		expect(matches(cheat, goblin)).toBe(false);
		expect(matches({ ...cheat, uuid: 'Actor.away' }, add('orc', 7, HOSTILE))).toBe(false);
	});

	it('counts a Friendly target too, because the player picked it', () => {
		const { add } = makeScene();
		const cheat = add('cheat', 0, FRIENDLY);
		const charmed = add('charmed', 5, FRIENDLY);
		add('fighter', 6, FRIENDLY);

		expect(matches(cheat, charmed)).toBe(true);
	});

	it('measures nothing for a rule that does not test it', () => {
		const { add, measurePath } = makeScene();
		const cheat = add('cheat', 0, FRIENDLY);
		const goblin = add('goblin', 5, HOSTILE);
		add('npc', 6, FRIENDLY);

		expect(matches(cheat, goblin, { target: 'prone' })).toBe(false);
		expect(measurePath).not.toHaveBeenCalled();
	});
});
