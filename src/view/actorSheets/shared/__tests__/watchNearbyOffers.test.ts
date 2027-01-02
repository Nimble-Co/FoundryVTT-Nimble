import { afterEach, expect, it, vi } from 'vitest';
import collectNearbyOffers from '#utils/companions/collectNearbyOffers.js';
import { watchNearbyOffers } from '../watchNearbyOffers.ts';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it('redraws only when the moving token changes which offers are in range', () => {
	vi.useFakeTimers();
	const handlers = new Map<string, (...args: unknown[]) => void>();
	vi.stubGlobal('Hooks', {
		on: (name: string, fn: (...args: unknown[]) => void) => handlers.set(name, fn),
		off: (name: string) => handlers.delete(name),
	});
	const scene = { id: 'scene', grid: { isGridless: true, size: 100 } };
	const user = { id: 'hero' };
	const taker = { id: 'pc', actorId: user.id, parent: scene, x: 0, y: 0, _source: { x: 0, y: 0 } };
	const range = vi.fn(() => 6);
	const rule = {
		type: 'offerToNearby',
		item: { uuid: 'Actor.giant.Item.stomp' },
		resolvedRange: range,
		resolvedCheckDc: () => 10,
		whoMayUse: 'any',
		usesPerCreature: 1,
	};
	const giant = {
		id: 'giant',
		actorId: 'other',
		parent: scene,
		actor: { items: [], rules: [rule] },
		x: 700,
		y: 0,
		_source: { x: 700, y: 0 },
	};
	vi.stubGlobal('canvas', { scene: { ...scene, tokens: [taker, giant] } });
	let visible = collectNearbyOffers(user);
	expect(visible).toHaveLength(0);
	const redraw = vi.fn(() => {
		visible = collectNearbyOffers(user);
	});
	const stop = watchNearbyOffers(user, () => visible, redraw);
	const change = handlers.get('updateToken')!;
	range.mockClear();
	change(giant, { rotation: 90 });
	change({ ...giant, actor: { items: [], rules: [] } }, { x: 100 });
	vi.runAllTimers();
	expect(range).not.toHaveBeenCalled();

	taker._source.x = 100;
	change(taker, { x: 100 });
	change(giant, { y: 0 });
	vi.runAllTimers();
	expect(redraw).toHaveBeenCalledTimes(1);
	expect(visible[0].offerId).not.toContain('.');
	giant._source.x = 600;
	change(giant, { x: 600 });
	vi.runAllTimers();
	expect(redraw).toHaveBeenCalledTimes(1);
	giant._source.x = 800;
	change(giant, { x: 800 });
	vi.runAllTimers();
	expect(redraw).toHaveBeenCalledTimes(2);
	expect(visible).toHaveLength(0);
	handlers.get('deleteToken')!(giant);
	stop();
	expect(handlers.size).toBe(0);
	expect(vi.getTimerCount()).toBe(0);
});
