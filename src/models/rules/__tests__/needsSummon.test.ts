import { describe, expect, it, vi } from 'vitest';
import { createItemRule } from '../../../../tests/fixtures/rules.js';
import { SUMMON_NEEDS_PATH, type SummonNeed } from '../../../utils/summons/summonNeeds.js';
import { NeedsSummonRule } from '../needsSummon.js';

interface MockActor {
	system: Record<string, unknown>;
	getRollData: () => Record<string, unknown>;
	getDomain: () => Set<string>;
}

function createMockActor(): MockActor {
	return {
		system: {},
		getRollData: vi.fn(() => ({})),
		getDomain: vi.fn(() => new Set<string>()),
	};
}

interface RuleOptions {
	isEmbedded?: boolean;
	predicateFails?: boolean;
	disabled?: boolean;
	uuid?: string;
}

function createRule(
	summonIdentifier: string,
	actor: MockActor,
	{ isEmbedded = true, predicateFails = false, disabled = false, uuid }: RuleOptions = {},
) {
	const rule = createItemRule<NeedsSummonRule>(
		NeedsSummonRule,
		'needsSummon',
		{ summonIdentifier },
		actor,
		{
			isEmbedded,
			...(uuid ? { uuid } : {}),
			...(predicateFails ? { predicate: { size: 1, test: () => false } } : {}),
		},
	);
	Object.assign(rule, { disabled });
	return rule;
}

const needsOf = (actor: MockActor) => (actor.system[SUMMON_NEEDS_PATH] ?? []) as SummonNeed[];

describe('NeedsSummonRule', () => {
	describe('class metadata', () => {
		it('exposes the picker group and i18n description key', () => {
			expect(NeedsSummonRule.group).toBe('grants');
			expect(NeedsSummonRule.description).toBe('NIMBLE.rules.needsSummon.description');
		});
	});

	describe('afterPrepareData', () => {
		it('publishes the need against the item that holds it', () => {
			const actor = createMockActor();

			createRule('lifebinding-spirit', actor).afterPrepareData();

			expect(needsOf(actor)).toEqual([
				{ itemId: 'test-item', summonIdentifier: 'lifebinding-spirit' },
			]);
		});

		it('publishes nothing when the rule is not on an actor', () => {
			const actor = createMockActor();

			createRule('lifebinding-spirit', actor, { isEmbedded: false }).afterPrepareData();

			expect(needsOf(actor)).toHaveLength(0);
		});

		it('publishes nothing when the rule is disabled', () => {
			const actor = createMockActor();

			createRule('lifebinding-spirit', actor, { disabled: true }).afterPrepareData();

			expect(needsOf(actor)).toHaveLength(0);
		});

		it('publishes nothing when the predicate fails', () => {
			const actor = createMockActor();

			createRule('lifebinding-spirit', actor, { predicateFails: true }).afterPrepareData();

			expect(needsOf(actor)).toHaveLength(0);
		});

		it('publishes nothing when no summon is named', () => {
			const actor = createMockActor();

			createRule('   ', actor).afterPrepareData();

			expect(needsOf(actor)).toHaveLength(0);
		});

		it('keeps one need for every rule that states one', () => {
			const actor = createMockActor();

			createRule('lifebinding-spirit', actor).afterPrepareData();
			createRule('shadow-minion', actor).afterPrepareData();

			expect(needsOf(actor).map((need) => need.summonIdentifier)).toEqual([
				'lifebinding-spirit',
				'shadow-minion',
			]);
		});
	});
});
