import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { SummonCreatureNode } from '#types/effectTree.js';
import type { ActiveSummon } from '../activeSummons.js';
import type { SummonDefinition, SummonPresence } from '../summonRules.js';

const cast = vi.fn(
	async (_request: unknown): Promise<ActiveSummon | null> => ({ id: 'cast-1' }) as ActiveSummon,
);

// Setup loads these modules through init, so a hoisted vi.mock would miss them.
let summonUnplacedForMessage: typeof import('../summonUnplacedForMessage.js').default;

beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../summonCreature.js', async (importOriginal) => ({
		...(await importOriginal<typeof import('../summonCreature.js')>()),
		default: cast,
	}));
	summonUnplacedForMessage = (await import('../summonUnplacedForMessage.js')).default;
});

function definition(identifier: string, presence: SummonPresence): SummonDefinition {
	return {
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
	};
}

function summonStep(id: string, summonIdentifier: string): SummonCreatureNode {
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

const spirit = definition('lifebinding-spirit', 'anchored');
const shadow = definition('summon-shadow', 'token');

function card(effects: SummonCreatureNode[], summoned: Record<string, string> = {}) {
	vi.stubGlobal('fromUuidSync', () => ({
		uuid: 'Actor.shepherd.Item.spirit',
		name: 'Lifebinding Spirit',
		actor: { id: 'shepherd', system: { summons: [spirit, shadow] } },
	}));
	return {
		id: 'message-1',
		flags: {
			[SYSTEM_ID]: { itemUuid: 'Actor.shepherd.Item.spirit', summonedSteps: summoned },
		} as Record<string, unknown>,
		system: { activation: { effects } },
		update: vi.fn(async () => undefined),
	};
}

beforeEach(() => {
	cast.mockClear();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('summonUnplacedForMessage', () => {
	it('brings in a summon that takes no square as the card posts', async () => {
		const posted = card([summonStep('step-1', 'lifebinding-spirit')]);

		await summonUnplacedForMessage(posted);

		expect(cast).toHaveBeenCalledTimes(1);
		expect(cast).toHaveBeenCalledWith(expect.objectContaining({ definition: spirit }));
		expect(posted.update).toHaveBeenCalledWith({
			[`flags.${SYSTEM_ID}.summonedSteps.step-1`]: 'cast-1',
		});
	});

	it('records a token cast for placement by the sheet or the card', async () => {
		const posted = card([summonStep('step-1', 'summon-shadow')]);

		await summonUnplacedForMessage(posted);

		expect(cast).toHaveBeenCalledWith(
			expect.objectContaining({
				definition: shadow,
				deferPlacement: { messageId: 'message-1', stepId: 'step-1' },
			}),
		);
	});

	it('leaves a step that already brought in its cast alone', async () => {
		const posted = card([summonStep('step-1', 'lifebinding-spirit')], { 'step-1': 'cast-0' });

		await summonUnplacedForMessage(posted);

		expect(cast).not.toHaveBeenCalled();
	});
});
