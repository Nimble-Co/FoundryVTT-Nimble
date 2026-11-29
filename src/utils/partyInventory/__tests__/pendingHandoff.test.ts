import { describe, expect, it } from 'vitest';
import { claimantFor, normalizeHandoffs } from '../pendingHandoff.ts';

const object = (id: string) => ({ _id: id, name: 'Dagger', type: 'object' as const, system: {} });

describe('normalizeHandoffs', () => {
	it('keeps a handoff that carries objects or coins, and drops anything else', () => {
		expect(
			normalizeHandoffs([
				{ id: 'a', toActorId: 'bob', fromUserId: 'u1', items: [object('dagger')] },
				{ id: 'b', toActorId: 'cara', coins: { gp: 2, sp: 0, cp: 0 } },
				{ id: 'c', toActorId: 'bob', items: [], coins: { gp: 0, sp: 0, cp: 0 } },
				{ id: '', toActorId: 'bob', items: [object('rope')] },
				{ toActorId: 'bob', items: [object('rope')] },
				'nonsense',
			]),
		).toEqual([
			{
				id: 'a',
				toActorId: 'bob',
				fromUserId: 'u1',
				items: [object('dagger')],
				coins: { gp: 0, sp: 0, cp: 0 },
			},
			{ id: 'b', toActorId: 'cara', fromUserId: '', items: [], coins: { gp: 2, sp: 0, cp: 0 } },
		]);
	});

	it('reads a missing or broken flag as nothing waiting', () => {
		expect(normalizeHandoffs(undefined)).toEqual([]);
		expect(normalizeHandoffs({ items: [] })).toEqual([]);
	});
});

describe('claimantFor', () => {
	const owners = new Set(['gm', 'bobsPlayer']);
	const ownsDestination = (user: { id?: string }) => owners.has(user.id ?? '');

	it('gives the delivery to an active GM', () => {
		expect(
			claimantFor(
				[
					{ id: 'bobsPlayer', isGM: false, active: true },
					{ id: 'gm', isGM: true, active: true },
				],
				ownsDestination,
			),
		).toBe('gm');
	});

	it('gives the delivery to one owner when no GM is connected', () => {
		expect(
			claimantFor(
				[
					{ id: 'gm', isGM: true, active: false },
					{ id: 'bobsPlayer', isGM: false, active: true },
				],
				ownsDestination,
			),
		).toBe('bobsPlayer');
	});

	it('picks the same owner on every client when two owners are connected', () => {
		const both = [
			{ id: 'bobsPlayer', isGM: false, active: true },
			{ id: 'alsoBobsPlayer', isGM: false, active: true },
		];
		owners.add('alsoBobsPlayer');

		expect(claimantFor(both, ownsDestination)).toBe('alsoBobsPlayer');
		expect(claimantFor([...both].reverse(), ownsDestination)).toBe('alsoBobsPlayer');
		owners.delete('alsoBobsPlayer');
	});

	it('leaves a handoff waiting when nobody connected owns the character', () => {
		expect(
			claimantFor([{ id: 'carasPlayer', isGM: false, active: true }], ownsDestination),
		).toBeNull();
		expect(claimantFor([{ id: 'gm', isGM: true, active: false }], ownsDestination)).toBeNull();
	});
});
