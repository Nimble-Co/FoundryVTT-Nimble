import { afterEach, describe, expect, it } from 'vitest';
import { heldByAPlayer } from '../heroAdapter.ts';

const world = game as unknown as { users?: unknown };
const original = world.users;

afterEach(() => {
	world.users = original;
});

function withUsers(users: { id: string; isGM: boolean }[], owners: Record<string, string[]>) {
	world.users = users;
	return (actorId: string) => ({
		id: actorId,
		type: 'character',
		testUserPermission: (user: unknown, permission: unknown) =>
			permission === 3 && (owners[actorId] ?? []).includes((user as { id: string }).id),
	});
}

describe('heldByAPlayer', () => {
	it('keeps a hero a player owns', () => {
		const actorOf = withUsers(
			[
				{ id: 'gm', isGM: true },
				{ id: 'bobsPlayer', isGM: false },
			],
			{ bob: ['bobsPlayer'] },
		);

		expect(heldByAPlayer(actorOf('bob'))).toBe(true);
	});

	it('drops a character only the GM owns', () => {
		const actorOf = withUsers(
			[
				{ id: 'gm', isGM: true },
				{ id: 'bobsPlayer', isGM: false },
			],
			{ shopkeeper: ['gm'] },
		);

		expect(heldByAPlayer(actorOf('shopkeeper'))).toBe(false);
	});

	it('drops a character nobody owns', () => {
		const actorOf = withUsers([{ id: 'bobsPlayer', isGM: false }], {});

		expect(heldByAPlayer(actorOf('spare'))).toBe(false);
	});
});
