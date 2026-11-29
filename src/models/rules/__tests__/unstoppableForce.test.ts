import { describe, expect, it, vi } from 'vitest';
import { ACTOR_WOUNDS_PATHS } from '#utils/actor/actorHpChangePaths.js';
import { giveWounds } from '#utils/actor/giveWounds.js';
import type { WoundCause } from '#utils/wounds/pendingWound.js';
import { packRuleFailures, readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { PendingWoundRule } from '../pendingWound.js';

const feature = readItem(
	'packs/classFeatures/core/berserker/savage-arsenal/unstoppable-force.json',
);

const shippedRules = rulesOfType(feature.system.rules, 'pendingWound');
const shippedRule = shippedRules[0] as Record<string, unknown>;

const dyingAndRaging = ['self:dying', 'self:raging'];
const WOUNDS_BEFORE = 1;

function berserker(tags: string[]) {
	const actor = {
		uuid: 'Actor.Berserker',
		name: 'Berserker',
		type: 'character',
		rules: [] as unknown[],
		isOwner: true,
		system: { attributes: { wounds: { value: WOUNDS_BEFORE, max: 6 } } },
		items: { contents: [] },
		getRollData: () => ({}),
		getDomain: () => tags,
		update: vi.fn(async (_data: Record<string, unknown>) => undefined),
	};
	const parent = { isEmbedded: true, actor, name: feature.name, uuid: 'item', getDomain: () => [] };
	const rule = new PendingWoundRule({ type: 'pendingWound' } as never, { strict: false } as never);
	Object.defineProperty(rule, 'parent', { value: parent, configurable: true });
	Object.assign(rule, {
		...shippedRule,
		predicate: new Predicate(shippedRule.predicate as never),
	});
	Object.defineProperty(rule, 'actor', { get: () => actor, configurable: true });
	actor.rules = [rule];
	return actor;
}

/** The Wounds that `giveWounds` writes onto a Berserker with these tags. */
async function woundsGained(
	tags: string[],
	amount: number,
	options: { cause?: WoundCause; critical?: boolean } = {},
): Promise<number> {
	const actor = berserker(tags);
	await giveWounds(actor, amount, { cause: options.cause ?? 'dyingDamage', ...options });
	const written = actor.update.mock.calls.at(-1)?.[0];
	return Number(written?.[ACTOR_WOUNDS_PATHS.value] ?? WOUNDS_BEFORE) - WOUNDS_BEFORE;
}

describe('Unstoppable Force', () => {
	it('ships one valid rule that lowers Dying Wounds while Raging, with no click', async () => {
		expect(await packRuleFailures(feature)).toEqual([]);
		expect(shippedRules).toHaveLength(1);
		expect(shippedRule).toMatchObject({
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
		expect(await woundsGained(dyingAndRaging, 2)).toBe(1);
	});

	it('turns the 3 Wounds of a crit into 2', async () => {
		expect(await woundsGained(dyingAndRaging, 3, { critical: true })).toBe(2);
	});

	it.each([
		['Dying but not Raging', ['self:dying']],
		['Raging but not Dying', ['self:raging']],
	])('gives the normal Wounds while %s', async (_label, tags) => {
		expect(await woundsGained(tags, 2)).toBe(2);
	});

	it('does not lower a Wound from another cause', async () => {
		expect(await woundsGained(dyingAndRaging, 1, { cause: 'dropToZero' })).toBe(1);
	});
});
