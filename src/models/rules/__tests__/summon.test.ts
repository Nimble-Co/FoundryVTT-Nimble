import { describe, expect, it, vi } from 'vitest';
import { createItemRule } from '../../../../tests/fixtures/rules.js';
import type { SummonDefinition } from '../../../utils/summons/summonRules.js';
import { SUMMONS_PATH } from '../../../utils/summons/summonRules.js';
import { SummonRule } from '../summon.js';

interface MockActor {
	system: Record<string, unknown>;
	getRollData: () => Record<string, unknown>;
	getDomain: () => Set<string>;
}

function createMockActor(rollData: Record<string, unknown> = {}): MockActor {
	return {
		system: {},
		getRollData: vi.fn(() => rollData),
		getDomain: vi.fn(() => new Set<string>()),
	};
}

function createRule(fields: Record<string, unknown>, actor: MockActor, predicateFails = false) {
	return createItemRule<SummonRule>(
		SummonRule,
		'summon',
		{
			creatureUuid: '',
			presence: null,
			broughtIn: null,
			statedEnd: '',
			controlInCombat: null,
			controlOutOfCombat: null,
			turnTiming: null,
			commandCost: null,
			commandsPerTurn: null,
			actionsPerTurn: null,
			disposition: null,
			onSceneChange: null,
			whenUncommanded: null,
			maxActive: '',
			atCap: 'ask',
			endConditions: [],
			...fields,
		},
		actor,
		predicateFails ? { predicate: { size: 1, test: () => false } } : {},
	);
}

const publishedSummons = (actor: MockActor) =>
	(actor.system[SUMMONS_PATH] ?? []) as SummonDefinition[];

describe('SummonRule', () => {
	describe('schema', () => {
		it('defines a field for every rule a summoning feature can state', () => {
			const schema = SummonRule.defineSchema();

			for (const field of [
				'type',
				'creatureUuid',
				'presence',
				'broughtIn',
				'statedEnd',
				'controlInCombat',
				'controlOutOfCombat',
				'turnTiming',
				'deathSummonUuid',
				'deathSummonCount',
				'deathSummonRange',
				'attackDicePerUpcast',
				'commandMode',
				'commandCost',
				'commandsPerTurn',
				'actionsPerTurn',
				'disposition',
				'onSceneChange',
				'whenUncommanded',
				'maxActive',
				'usePools',
				'atCap',
				'endConditions',
			]) {
				expect(schema).toHaveProperty(field);
			}
		});

		it('starts every stated rule unset, because no published rule supplies a default', () => {
			const schema = SummonRule.defineSchema();

			for (const field of [
				'presence',
				'broughtIn',
				'controlInCombat',
				'controlOutOfCombat',
				'turnTiming',
				'commandMode',
				'commandCost',
				'commandsPerTurn',
				'actionsPerTurn',
				'disposition',
				'onSceneChange',
				'whenUncommanded',
			]) {
				expect(schema[field as keyof typeof schema].initial).toBeNull();
			}
			expect(schema.statedEnd.initial).toBe('');
		});

		it('separates control in combat from control out of combat', () => {
			const schema = SummonRule.defineSchema();

			expect(schema).toHaveProperty('controlInCombat');
			expect(schema).toHaveProperty('controlOutOfCombat');
		});
	});

	describe('class metadata', () => {
		it('exposes the picker group and i18n description key', () => {
			expect(SummonRule.group).toBe('grants');
			expect(SummonRule.description).toBe('NIMBLE.rules.summon.description');
		});
	});

	describe('afterPrepareData', () => {
		it('publishes the summon on the actor', () => {
			const actor = createMockActor();
			const rule = createRule({ creatureUuid: 'Actor.shadow-minion' }, actor);

			rule.afterPrepareData();

			const [definition] = publishedSummons(actor);
			expect(definition.creatureUuid).toBe('Actor.shadow-minion');
			expect(definition.source).toBe('Test Item');
			expect(definition.sourceId).toBe('test-item');
		});

		it('publishes nothing when the predicate fails', () => {
			const actor = createMockActor();
			const rule = createRule({ creatureUuid: 'Actor.shadow-minion' }, actor, true);

			rule.afterPrepareData();

			expect(publishedSummons(actor)).toHaveLength(0);
		});

		it('resolves the cap formula against the summoner', () => {
			const actor = createMockActor({ intelligence: 3 });
			const rule = createRule({ maxActive: '@intelligence' }, actor);

			rule.afterPrepareData();

			expect(publishedSummons(actor)[0].resolvedMax).toBe(3);
		});

		it('reports no cap when the feature states none', () => {
			const actor = createMockActor();
			const rule = createRule({ maxActive: '' }, actor);

			rule.afterPrepareData();

			expect(publishedSummons(actor)[0].resolvedMax).toBeNull();
		});

		it('keeps a stated command cost of 0 distinct from an unstated one', () => {
			const actor = createMockActor();
			const free = createRule({ commandMode: 'group', commandCost: 0 }, actor);
			free.afterPrepareData();

			const unstated = createMockActor();
			createRule({ commandCost: null }, unstated).afterPrepareData();

			expect(publishedSummons(actor)[0].rules).toMatchObject({
				commandMode: 'group',
				commandCost: 0,
			});
			expect(publishedSummons(unstated)[0].rules.commandCost).toBeNull();
		});

		it('carries every end condition the feature states', () => {
			const actor = createMockActor();
			const rule = createRule(
				{
					endConditions: [
						{ kind: 'event', event: 'combatEnd' },
						{ kind: 'event', event: 'rest' },
					],
				},
				actor,
			);

			rule.afterPrepareData();

			expect(publishedSummons(actor)[0].rules.endConditions).toHaveLength(2);
		});
	});
});
