import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { SummonCreatureNode } from '#types/effectTree.js';
import type { ActiveSummon } from '#utils/summons/activeSummons.js';
import type { SummonDefinition, SummonPresence } from '#utils/summons/summonRules.js';
import { countForStep, definitionForStep } from '../summonFromCard.js';

const cast = vi.fn(
	async (_request: unknown): Promise<ActiveSummon | null> => ({ id: 'cast-1' }) as ActiveSummon,
);

// Setup loads these modules through init, so a hoisted vi.mock would miss them.
let summonFromCard: typeof import('../summonFromCard.js').summonFromCard;
let summonedFromStep: typeof import('../summonFromCard.js').summonedFromStep;
let stepTakesASquare: typeof import('../summonFromCard.js').stepTakesASquare;

beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../../summons/summonCreature.js', async (importOriginal) => ({
		...(await importOriginal<typeof import('../../summons/summonCreature.js')>()),
		default: cast,
	}));
	({ summonFromCard, summonedFromStep, stepTakesASquare } = await import('../summonFromCard.js'));
});

const definition = (
	identifier: string,
	presence: SummonPresence | null = null,
): SummonDefinition => ({
	identifier,
	source: identifier,
	sourceId: identifier,
	sourceImg: '',
	creatureUuid: `Actor.${identifier}`,
	resolvedMax: null,
	rules: {
		presence,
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
	},
});

describe('definitionForStep', () => {
	it('prefers the item on the card when two items define the same summon', () => {
		const first = definition('shadow');
		const second = { ...first, sourceId: 'second' };
		expect(definitionForStep([first, second], 'shadow', 'second')).toBe(second);
		expect(definitionForStep([first, second], '', 'second')).toBe(second);
		expect(definitionForStep([first, second], 'shadow')).toBeNull();
	});

	it('uses the rule the step names', () => {
		const summons = [definition('summon-shadow'), definition('greater-shadow')];

		expect(definitionForStep(summons, 'greater-shadow')?.identifier).toBe('greater-shadow');
	});

	it('uses the only rule when the step names none', () => {
		expect(definitionForStep([definition('summon-shadow')], '')?.identifier).toBe('summon-shadow');
	});

	it('refuses to guess between two rules when the step names none', () => {
		const summons = [definition('summon-shadow'), definition('greater-shadow')];

		expect(definitionForStep(summons, '')).toBeNull();
	});

	it('finds nothing when the named rule is not on the item', () => {
		expect(definitionForStep([definition('summon-shadow')], 'spark-buddy')).toBeNull();
	});

	it('finds nothing on an item with no summon rules at all', () => {
		expect(definitionForStep([], '')).toBeNull();
	});
});

describe('countForStep', () => {
	it('brings in one when the step says nothing', () => {
		expect(countForStep('', {})).toBe(1);
	});

	it('reads a plain number', () => {
		expect(countForStep('5', {})).toBe(5);
	});

	it('resolves a formula against the summoner', () => {
		// Greater Shadow explodes into 5 shadow minions, +1 per upcast step.
		expect(countForStep('@intelligence', { intelligence: 3 })).toBe(3);
	});

	it('never brings in less than one', () => {
		expect(countForStep('0', {})).toBe(1);
		expect(countForStep('-4', {})).toBe(1);
	});

	it('falls back to one when the formula will not resolve', () => {
		expect(countForStep('@missing', {})).toBe(1);
	});
});

function summonStep(summonIdentifier: string, id = 'step-1'): SummonCreatureNode {
	return {
		id,
		type: 'summonCreature',
		summonIdentifier,
		count: '',
		text: '',
		parentContext: null,
		parentNode: null,
	};
}

function card(summons: SummonDefinition[]) {
	const used = {
		id: 'message-1',
		flags: { [SYSTEM_ID]: {} } as Record<string, Record<string, unknown>>,
		system: {},
		update: vi.fn(async (data: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(data)) {
				const key = path.split('.').slice(2).join('.');
				foundry.utils.setProperty(used.flags[SYSTEM_ID], key, value);
			}
			return used;
		}),
	};
	used.flags[SYSTEM_ID].itemUuid = 'Actor.shepherd.Item.spirit';
	vi.stubGlobal('fromUuidSync', () => ({
		uuid: 'Actor.shepherd.Item.spirit',
		name: 'Lifebinding Spirit',
		actor: { id: 'shepherd', system: { summons } },
	}));
	return used;
}

beforeEach(() => {
	cast.mockClear();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('summonFromCard', () => {
	it('records the cast on the card under the step that brought it in', async () => {
		const spirit = definition('lifebinding-spirit', 'anchored');
		const used = card([spirit]);

		await summonFromCard(used, summonStep('lifebinding-spirit'));

		expect(cast).toHaveBeenCalledTimes(1);
		expect(used.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.summonedSteps.step-1`]: 'cast-1',
		});
		expect(summonedFromStep(used, 'step-1')).toBe('cast-1');
		expect(summonedFromStep(used, 'step-2')).toBeNull();
	});

	it.each([
		{ mana: 1, steps: 0, heals: 1 },
		{ mana: 2, steps: 1, heals: 2 },
		{ mana: 3, steps: 2, heals: 3 },
		{ mana: 2, steps: 2, heals: 2 },
		{ mana: 5, steps: 4, heals: 5 },
		{ mana: 0, steps: 0, heals: 0 },
	])(
		'gives $heals heals for $steps upcast steps at a cost of $mana Mana',
		async ({ mana, steps, heals }) => {
			const spirit = definition('lifebinding-spirit', 'anchored');
			spirit.rules.usePools = [
				{
					identifier: 'heals',
					unit: 'heal',
					max: '@castManaSpent - @upcastSteps',
					dismissWhenEmpty: true,
				},
			];
			const used = card([spirit]);
			used.system = {
				castManaSpent: mana,
				upcast: steps
					? {
							upcastSteps: steps,
							appliedDeltas: [{ operation: 'addUses', value: 1, poolIdentifier: 'heals' }],
						}
					: null,
			};
			await summonFromCard(used, summonStep('lifebinding-spirit'));
			expect(cast).toHaveBeenCalledWith(
				expect.objectContaining({
					count: 1,
					usePools: [
						{
							identifier: 'heals',
							unit: 'heal',
							max: heals,
							remaining: heals,
							dismissWhenEmpty: true,
						},
					],
					upcastSteps: steps,
					manaSpent: mana,
				}),
			);
		},
	);

	it('adds the selected per-tier bonus only to the named pool', async () => {
		const fox = definition('iron-fox', 'anchored');
		fox.rules.usePools = [
			{ identifier: 'claw', max: '@castManaSpent', dismissWhenEmpty: false },
			{ identifier: 'bite', max: '2', dismissWhenEmpty: true },
		];
		const used = card([fox]);
		used.system = {
			castManaSpent: 3,
			upcast: {
				upcastSteps: 2,
				appliedDeltas: [{ operation: 'addUses', value: 2, poolIdentifier: 'bite' }],
			},
		};
		await summonFromCard(used, summonStep('iron-fox'));
		expect(cast.mock.calls[0][0]).toMatchObject({
			usePools: [
				{ identifier: 'claw', remaining: 3 },
				{ identifier: 'bite', remaining: 6 },
			],
		});
	});

	it('writes nothing when the summon did not happen', async () => {
		cast.mockResolvedValueOnce(null);
		const used = card([definition('lifebinding-spirit', 'anchored')]);

		await summonFromCard(used, summonStep('lifebinding-spirit'));

		expect(used.update).not.toHaveBeenCalled();
		expect(summonedFromStep(used, 'step-1')).toBeNull();
	});
});

describe('stepTakesASquare', () => {
	it('is false for an anchored spirit, which rides its summoner', () => {
		const used = card([definition('lifebinding-spirit', 'anchored')]);

		expect(stepTakesASquare(used, summonStep('lifebinding-spirit'))).toBe(false);
	});

	it('is true for a creature that stands on the map', () => {
		const used = card([definition('summon-shadow', 'token')]);

		expect(stepTakesASquare(used, summonStep('summon-shadow'))).toBe(true);
	});

	it('is true when the step names a rule the summoner does not have', () => {
		const used = card([definition('lifebinding-spirit', 'anchored')]);

		expect(stepTakesASquare(used, summonStep('spark-buddy'))).toBe(true);
	});
});
