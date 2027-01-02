import { describe, expect, it, vi } from 'vitest';

vi.mock('../../actor/applyEffectToActor.js', () => ({
	applyEffectHere: vi.fn(),
}));

async function loadLifetime() {
	vi.resetModules();
	const effects = await import('../../actor/applyEffectToActor.js');
	const lifetime = await import('../summonLifetime.js');
	return {
		applyEffectHere: effects.applyEffectHere,
		startSummonLifetime: lifetime.startSummonLifetime,
	};
}

const summoner = { uuid: 'Actor.hero', name: 'Briar' };
const untilRest = {
	kind: 'event' as const,
	boundary: null,
	clock: null,
	span: null,
	value: null,
	units: null,
	who: null,
	event: null,
	effectName: '',
};

describe('startSummonLifetime', () => {
	it('stores the id of the effect that was applied', async () => {
		const { applyEffectHere, startSummonLifetime } = await loadLifetime();
		vi.mocked(applyEffectHere).mockResolvedValue({
			effectUuid: 'Actor.hero.ActiveEffect.spirit1',
			actorName: 'Briar',
		});

		const id = await startSummonLifetime(summoner, 'cast-1', 'Lifebinding Spirit', [untilRest]);

		expect(id).toBe('spirit1');
	});

	it('stores nothing when the feature states no ending', async () => {
		const { applyEffectHere, startSummonLifetime } = await loadLifetime();

		const id = await startSummonLifetime(summoner, 'cast-1', 'Greater Shadow', []);

		expect(id).toBeNull();
		expect(applyEffectHere).not.toHaveBeenCalled();
	});
});
