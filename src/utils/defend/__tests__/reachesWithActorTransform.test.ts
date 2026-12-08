import { beforeAll, describe, expect, it, vi } from 'vitest';

const areWithinSpaces = vi.fn(
	(_hero: unknown, _ally: unknown, _spaces: number, overrides?: Map<string, { width: number }>) =>
		(overrides?.get('tessa')?.width ?? 1) >= 2,
);

let reachesWithActorTransform: typeof import('../reachesWithActorTransform.js').reachesWithActorTransform;

// Setup loads the real token module, so a hoisted vi.mock would miss it.
beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../../tokens/tokenAdjacency.js', async (importOriginal) => ({
		...(await importOriginal<object>()),
		areWithinSpaces,
	}));
	({ reachesWithActorTransform } = await import('../reachesWithActorTransform.js'));
});

/** A 1-space token on a gridless scene. */
function token(id: string) {
	const place = { x: 0, y: 0, width: 1, height: 1, depth: 1, shape: 0 };
	return {
		document: {
			id,
			_source: place,
			parent: { grid: { isGridless: true } },
			getCenterPoint: (at: typeof place) => ({ x: at.x + at.width * 50, y: at.y + at.height * 50 }),
			getSnappedPosition: (at: typeof place) => at,
		},
	} as never;
}

/** A Form item: no creature and its own size, or a creature that the player picks. */
const actorTransformItem = (transformation: object) =>
	({
		id: 'form',
		uuid: 'Item.form',
		name: 'Form',
		type: 'feature',
		effects: [{ system: { transformation } }],
	}) as never;

const large = actorTransformItem({
	creatureChoice: 'none',
	none: { size: 'large' },
	numbers: { size: 'form' },
});

describe('reachesWithForm', () => {
	it('measures with the token size of the Form that the item starts', () => {
		expect(reachesWithActorTransform(token('tessa'), token('bram'), 12, [large])).toBe(true);
		expect(areWithinSpaces.mock.lastCall?.[3]?.get('tessa')).toMatchObject({ width: 2, height: 2 });
	});

	it('measures with the size now when there is no item, the Form keeps the size, or the size is not known yet', () => {
		const keeps = actorTransformItem({
			creatureChoice: 'none',
			none: { size: 'large' },
			numbers: { size: 'keep' },
		});
		const picked = actorTransformItem({ creatureChoice: 'list', numbers: { size: 'form' } });

		for (const items of [[], [keeps], [picked]]) {
			expect(reachesWithActorTransform(token('tessa'), token('bram'), 12, items)).toBe(false);
			expect(areWithinSpaces.mock.lastCall?.[3]).toBeUndefined();
		}
	});

	it('reaches when one of several items does', () => {
		expect(
			reachesWithActorTransform(token('tessa'), token('bram'), 12, [actorTransformItem({}), large]),
		).toBe(true);
	});
});
