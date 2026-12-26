import { describe, expect, it } from 'vitest';
import { hitDiceWoundHealOf } from '#utils/actor/hitDiceWoundHeal.js';
import { createItemRule } from '../../../../tests/fixtures/rules.js';
import { HitDiceHealWoundsRule } from '../hitDiceHealWounds.js';

function hero(rules: unknown[] = []) {
	const actor = {
		name: 'Brann',
		type: 'character',
		system: {},
		rules,
		getRollData: () => ({}),
		getDomain: () => [],
	};
	return actor;
}

function tenacity(
	actor: ReturnType<typeof hero>,
	fields: Record<string, unknown> = {},
	predicate?: { size: number; test: () => boolean },
) {
	const rule = createItemRule(
		HitDiceHealWoundsRule,
		'hitDiceHealWounds',
		{ type: 'hitDiceHealWounds', label: 'Mountainous Tenacity', hpPerWound: 10, ...fields },
		actor,
		{ predicate },
	);
	actor.rules.push(rule);
	return rule;
}

describe('HitDiceHealWoundsRule', () => {
	it('gives its name and the HP for each Wound', () => {
		const actor = hero();
		tenacity(actor);

		expect(hitDiceWoundHealOf(actor)).toEqual({ label: 'Mountainous Tenacity', hpPerWound: 10 });
	});

	it('gives nothing to a hero with no such rule', () => {
		expect(hitDiceWoundHealOf(hero())).toBeNull();
	});

	it('gives nothing when its predicate fails', () => {
		const actor = hero();
		tenacity(actor, {}, { size: 1, test: () => false });

		expect(hitDiceWoundHealOf(actor)).toBeNull();
	});

	it('takes the lowest HP for each Wound from two rules', () => {
		const actor = hero();
		tenacity(actor, { hpPerWound: 10 });
		tenacity(actor, { hpPerWound: 6 });

		expect(hitDiceWoundHealOf(actor)?.hpPerWound).toBe(6);
	});
});
