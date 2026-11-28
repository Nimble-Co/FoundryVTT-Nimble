import { describe, expect, it, vi } from 'vitest';
import { alterPendingWound } from '#utils/wounds/pendingWound.js';
import { readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { PendingWoundRule } from '../pendingWound.js';

const feature = readItem(
	'packs/classFeatures/core/berserker/savage-arsenal/unstoppable-force.json',
);

function shippedRule() {
	const rules = rulesOfType(feature.system.rules, 'pendingWound');
	expect(rules).toHaveLength(1);
	return rules[0] as Record<string, unknown>;
}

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
	const source = shippedRule();
	const parent = { isEmbedded: true, actor, name: feature.name, uuid: 'item', getDomain: () => [] };
	const rule = new PendingWoundRule({ type: 'pendingWound' } as never, { strict: false } as never);
	Object.defineProperty(rule, 'parent', { value: parent, configurable: true });
	Object.assign(rule, {
		whenAmount: 0,
		onlyLastWound: false,
		reach: 0,
		redirectTo: 'source',
		moveDistance: '',
		chargePoolIdentifier: '',
		...source,
		predicate: new Predicate(source.predicate as never),
	});
	Object.defineProperty(rule, 'actor', { get: () => actor, configurable: true });
	actor.rules = [rule];
	return actor;
}

const dyingAndRaging = ['self:dying', 'self:raging'];

describe('Unstoppable Force', () => {
	it('lowers Wounds from damage taken while Dying and Raging, with no click', () => {
		expect(shippedRule()).toMatchObject({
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
