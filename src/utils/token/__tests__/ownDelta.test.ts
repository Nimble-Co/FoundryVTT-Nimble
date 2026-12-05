import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { giveOwnDeltas } from '../ownDelta.js';

const operators = foundry.data.operators as unknown as Record<string, unknown>;

function token(
	id: string,
	data: { actorLink?: boolean; actorId?: string | null; delta?: object | null },
) {
	const { actorLink = false, actorId = 'actor-1', delta = null } = data;
	return { id, actorLink, actorId, _source: { delta } };
}

function scene(...tokens: ReturnType<typeof token>[]) {
	return { tokens, updateEmbeddedDocuments: vi.fn(async () => []) };
}

describe('giveOwnDeltas', () => {
	beforeEach(() => {
		operators.ForcedReplacement = { create: (value: unknown) => ({ replaced: value }) };
	});

	afterEach(() => {
		delete operators.ForcedReplacement;
	});

	it('replaces the missing own data of each unlinked token with empty data, one write a scene', async () => {
		const goblins = scene(token('g1', {}), token('g2', {}));

		await giveOwnDeltas([goblins]);

		expect(goblins.updateEmbeddedDocuments).toHaveBeenCalledTimes(1);
		expect(goblins.updateEmbeddedDocuments).toHaveBeenCalledWith('Token', [
			{ _id: 'g1', delta: { replaced: { _id: 'g1' } } },
			{ _id: 'g2', delta: { replaced: { _id: 'g2' } } },
		]);
	});

	it('leaves linked tokens, tokens with no actor and tokens with own data', async () => {
		const mixed = scene(
			token('hero', { actorLink: true }),
			token('marker', { actorId: null }),
			token('hurt', { delta: { system: { attributes: { hp: { value: 3 } } } } }),
			token('fresh', {}),
		);
		const quiet = scene(token('hero', { actorLink: true }));

		await giveOwnDeltas([mixed, quiet]);

		expect(mixed.updateEmbeddedDocuments).toHaveBeenCalledWith('Token', [
			{ _id: 'fresh', delta: { replaced: { _id: 'fresh' } } },
		]);
		expect(quiet.updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('goes on with the next scene when a write fails', async () => {
		const broken = scene(token('a', {}));
		broken.updateEmbeddedDocuments.mockRejectedValueOnce(new Error('no'));
		const next = scene(token('b', {}));
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});

		await giveOwnDeltas([broken, next]);

		expect(next.updateEmbeddedDocuments).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});
});
