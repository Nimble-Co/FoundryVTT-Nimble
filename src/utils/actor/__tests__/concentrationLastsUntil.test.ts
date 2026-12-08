import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { concentrationLastsUntil } from '../concentration.js';

const zeroHp = { kind: 'event', who: 'holder', event: 'zeroHp' };
const spell = (quantity: unknown, type: string) => ({
	tags: new Set<string>(),
	system: { activation: { duration: { quantity, type } } },
});

describe('concentrationLastsUntil', () => {
	let saved: unknown;
	beforeEach(() => {
		saved = (CONFIG as { statusEffects?: unknown }).statusEffects;
		(CONFIG as { statusEffects?: unknown }).statusEffects = [
			{ id: 'concentration', system: { lastsUntil: [zeroHp] } },
		];
	});
	afterEach(() => {
		(CONFIG as { statusEffects?: unknown }).statusEffects = saved;
	});

	it('adds "for 1 minute" to the moments of Concentrating for "Up to 1 minute"', () => {
		expect(concentrationLastsUntil(spell(1, 'minute'))).toEqual([
			zeroHp,
			expect.objectContaining({ kind: 'time', value: 1, units: 'minutes' }),
		]);
		expect(concentrationLastsUntil(spell('2', 'hour'))?.[1]).toMatchObject({
			value: 2,
			units: 'hours',
		});
	});

	it('reads the Duration it is given over the Duration of the item', () => {
		expect(
			concentrationLastsUntil(spell(1, 'minute'), { quantity: 2, type: 'minute' })?.[1],
		).toMatchObject({
			value: 2,
			units: 'minutes',
		});
		expect(concentrationLastsUntil(spell(1, 'minute'), null)?.[1]).toMatchObject({ value: 1 });
	});

	it('gives nothing for a Duration that is not in minutes or hours', () => {
		expect(concentrationLastsUntil(spell(1, 'round'))).toBeUndefined();
		expect(concentrationLastsUntil(spell(null, 'minute'))).toBeUndefined();
		expect(concentrationLastsUntil({ tags: new Set() })).toBeUndefined();
	});
});

describe('applyCasterConcentration', () => {
	const applyCondition = vi.fn();
	let applyCasterConcentration: typeof import('../concentration.js').applyCasterConcentration;

	beforeAll(async () => {
		vi.resetModules();
		vi.doMock('../applyConditionToActor.js', () => ({ default: applyCondition }));
		vi.doMock('../../../settings/automationSettings.js', () => ({
			isRuleAutomationEnabled: () => true,
		}));
		vi.doMock('../../../hooks/conditionImmunityGuard.js', () => ({
			isConditionImmune: () => false,
		}));
		({ applyCasterConcentration } = await import('../concentration.js'));
	});

	afterAll(() => {
		vi.doUnmock('../applyConditionToActor.js');
		vi.doUnmock('../../../settings/automationSettings.js');
		vi.doUnmock('../../../hooks/conditionImmunityGuard.js');
		vi.resetModules();
	});

	let saved: unknown;
	const caster = { uuid: 'Actor.hero', effects: [] };
	const winds = {
		uuid: 'Actor.hero.Item.winds',
		tags: new Set(['property:concentration']),
		actor: caster,
		system: { activation: { duration: { quantity: 1, type: 'minute' } } },
	};

	beforeEach(() => {
		applyCondition.mockReset().mockResolvedValue({ id: 'conc' });
		saved = (CONFIG as { statusEffects?: unknown }).statusEffects;
		(CONFIG as { statusEffects?: unknown }).statusEffects = [
			{ id: 'concentration', system: { lastsUntil: [] } },
		];
	});

	afterEach(() => {
		(CONFIG as { statusEffects?: unknown }).statusEffects = saved;
	});

	function appliedTime() {
		const [, , options] = applyCondition.mock.calls[0] as [
			unknown,
			unknown,
			{ lastsUntil?: { value: number; units: string }[] },
		];
		return options.lastsUntil?.find((moment) => moment.units);
	}

	it('lasts the Duration of the card it is cast with, which an upcast can raise', async () => {
		const { outcome } = await applyCasterConcentration(winds, {
			duration: { quantity: 2, type: 'minute' },
		});

		expect(outcome).toBe('applied');
		expect(appliedTime()).toMatchObject({ value: 2, units: 'minutes' });
	});

	it("lasts the item's Duration with no card activation", async () => {
		await applyCasterConcentration(winds);

		expect(appliedTime()).toMatchObject({ value: 1, units: 'minutes' });
	});
});
