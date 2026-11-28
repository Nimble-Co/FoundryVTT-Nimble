import { describe, expect, it, vi } from 'vitest';
import { alterPendingWound } from '#utils/wounds/pendingWound.js';
import { packRuleFailures, readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { PendingWoundRule } from '../pendingWound.js';

const feature = readItem(
	'packs/classFeatures/core/berserker/savage-arsenal/unstoppable-force.json',
);

const shippedRules = rulesOfType(feature.system.rules, 'pendingWound');
const source = shippedRules[0] as Record<string, unknown>;

function berserker(tags: string[]) {
	const actor = {
		uuid: 'Actor.Berserker',
		name: 'Berserker',
		type: 'character',
		rules: [] as unknown[],
		system: { attributes: { wounds: { value: 1, max: 6 } } },
		items: { contents: [] },
		getRollData: () => ({}),
		getDomain: () => tags,
		update: vi.fn(async () => undefined),
	};
	const parent = { isEmbedded: true, actor, name: feature.name, uuid: 'item', getDomain: () => [] };
	const rule = new PendingWoundRule({ type: 'pendingWound' } as never, { strict: false } as never);
	Object.defineProperty(rule, 'parent', { value: parent, configurable: true });
	Object.assign(rule, {
		...source,
		predicate: new Predicate(source.predicate as never),
	});
	Object.defineProperty(rule, 'actor', { get: () => actor, configurable: true });
	actor.rules = [rule];
	return actor;
}

const dyingAndRaging = ['self:dying', 'self:raging'];

describe('Unstoppable Force', () => {
	it('ships one valid rule that lowers Dying Wounds while Raging, with no click', async () => {
		expect(await packRuleFailures(feature)).toEqual([]);
		expect(shippedRules).toHaveLength(1);
		expect(source).toMatchObject({
			change: 'lower',
			amount: '1',
			cause: 'dyingDamage',
			critical: 'any',
			choice: 'automatic',
			watch: 'self',
			predicate: { $and: ['self:dying', 'self:raging'] },
		});
	});

	it('turns the 2 Wounds of a hit into 1', async () => {
		const outcome = await alterPendingWound({
			actor: berserker(dyingAndRaging),
			amount: 2,
			cause: 'dyingDamage',
		});
		expect(outcome.land).toBe(1);
		expect(outcome.negated).toBe(0);
	});

	it('turns the 3 Wounds of a crit into 2', async () => {
		const outcome = await alterPendingWound({
			actor: berserker(dyingAndRaging),
			amount: 3,
			cause: 'dyingDamage',
			critical: true,
		});
		expect(outcome.land).toBe(2);
	});

	it.each([
		['Dying but not Raging', ['self:dying']],
		['Raging but not Dying', ['self:raging']],
	])('gives the normal Wounds while %s', async (_label, tags) => {
		const outcome = await alterPendingWound({
			actor: berserker(tags),
			amount: 2,
			cause: 'dyingDamage',
		});
		expect(outcome.land).toBe(2);
	});

	it('does not lower a Wound from another cause', async () => {
		const outcome = await alterPendingWound({
			actor: berserker(dyingAndRaging),
			amount: 1,
			cause: 'dropToZero',
		});
		expect(outcome.land).toBe(1);
	});
});
