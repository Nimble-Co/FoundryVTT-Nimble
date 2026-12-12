import { afterEach, describe, expect, it, vi } from 'vitest';
import { HitDiceManager } from '../HitDiceManager.js';

function createActor(hitDiceBonus: number, current = 3) {
	return {
		classes: {
			fighter: {
				hitDice: {
					size: 8,
					total: 3,
				},
				system: { hitDieSize: 8, classLevel: 3 },
			},
		},
		system: {
			abilities: {
				strength: {
					mod: 0,
				},
			},
			attributes: {
				hitDice: {
					8: {
						current,
						bonus: hitDiceBonus,
					},
				},
				bonusHitDice: [],
			},
		},
		update: () => undefined,
		applyHealing: () => undefined,
	} as unknown as ConstructorParameters<typeof HitDiceManager>[0];
}

describe('HitDiceManager', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('applies negative maxHitDice bonuses to the rollable pool', () => {
		const manager = new HitDiceManager(createActor(-1));

		expect(manager.max).toBe(2);
		expect(manager.value).toBe(2);
		expect(manager.bySize[8]).toEqual({
			current: 2,
			total: 2,
			temporary: 0,
		});
	});

	it('does not let negative maxHitDice bonuses create negative totals', () => {
		const manager = new HitDiceManager(createActor(-5));

		expect(manager.max).toBe(0);
		expect(manager.value).toBe(0);
		expect(manager.bySize[8]).toEqual({
			current: 0,
			total: 0,
			temporary: 0,
		});
	});

	it('a size with only temporary dice can still be rolled', () => {
		const actor = createActor(-5, 2);
		(actor.system.attributes.hitDice[8] as { temporary?: number }).temporary = 2;
		const manager = new HitDiceManager(actor);

		expect(manager.bySize[8]).toEqual({ current: 2, total: 0, temporary: 2 });
		expect([...manager.dieSizes]).toEqual([8]);
	});

	it('a roll spends temporary dice first', async () => {
		const actor = createActor(0, 5);
		Object.assign(actor.system.attributes.hitDice[8], { temporary: 2 });
		const update = vi.fn();
		Object.assign(actor, { update });
		vi.stubGlobal(
			'Roll',
			class {
				total = 4;
				async roll() {
					return this;
				}
			},
		);
		vi.stubGlobal('ChatMessage', { getSpeaker: () => ({}), create: vi.fn() });
		vi.stubGlobal('CONFIG', { ...CONFIG, sounds: { dice: '' } });

		await new HitDiceManager(actor).rollHitDice(8, 1, false, false, true);

		expect(update).toHaveBeenCalledWith({
			'system.attributes.hitDice.8.current': 4,
			'system.attributes.hitDice.8.temporary': 1,
		});
	});

	it('rest recovery counts only the permanent dice', () => {
		const actor = createActor(0, 2);
		Object.assign(actor.system.attributes.hitDice[8], { temporary: 1 });

		const { updates, recoveredData } = new HitDiceManager(actor).getUpdateData({
			upperLimit: 3,
		});

		expect(recoveredData).toEqual({ 8: 2 });
		expect(updates).toEqual({ 'system.attributes.hitDice.8.current': 4 });
	});
});
