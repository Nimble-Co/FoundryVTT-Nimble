import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STATUS_EFFECT_IDS } from '../../../config/registerConditionsConfig.js';
import {
	attackCannotBeDefended,
	defendReactors,
	reactorCannotUseReason,
} from '../defendReactors.js';

const PIP_TOKEN = 'Scene.s.Token.pip';
const BRAM_TOKEN = 'Scene.s.Token.bram';
const OGRE_TOKEN = 'Scene.s.Token.ogre';

const pip = { uuid: 'Actor.pip', id: 'pip', type: 'character', name: 'Pip' };
const bram = { uuid: 'Actor.bram', id: 'bram', type: 'character', name: 'Bram' };
const ogre = { uuid: 'Actor.ogre', id: 'ogre', type: 'npc', name: 'Ogre' };

const documents: Record<string, unknown> = {
	[PIP_TOKEN]: { id: 'pip-token', actor: pip },
	[BRAM_TOKEN]: { id: 'bram-token', actor: bram },
	[OGRE_TOKEN]: { id: 'ogre-token', actor: ogre },
	'Actor.pip': pip,
	'Actor.bram': bram,
};

type Globals = { fromUuidSync: ReturnType<typeof vi.fn>; game: Record<string, unknown> };

function globals() {
	return globalThis as unknown as Globals;
}

const fromUuidSyncBefore = Object.getOwnPropertyDescriptor(globalThis, 'fromUuidSync');
const gameActorsBefore = globals().game.actors;

function defendRecord(tokenUuid: string) {
	return { id: 'd1', tokenUuid, actorUuid: 'Actor.pip', armor: 3 };
}

function interpose(id: string, targetTokenUuid: string, actorUuid = 'Actor.bram') {
	return {
		id,
		kind: 'redirectToSelf',
		used: false,
		actorUuid,
		tokenUuid: BRAM_TOKEN,
		targetTokenUuid,
	};
}

function card(system: Record<string, unknown>, speaker: Record<string, unknown> | null = null) {
	return {
		system: { targets: [PIP_TOKEN], isMiss: false, defends: [], damageAppliedTo: [], ...system },
		speaker,
	};
}

beforeEach(() => {
	globals().fromUuidSync = vi.fn((uuid: string) => documents[uuid] ?? null);
});

afterEach(() => {
	if (fromUuidSyncBefore) Object.defineProperty(globalThis, 'fromUuidSync', fromUuidSyncBefore);
	else Reflect.deleteProperty(globalThis, 'fromUuidSync');
	globals().game.actors = gameActorsBefore;
});

describe('defendReactors', () => {
	it('lists a hero the attack hits, and not a monster', () => {
		const reactors = defendReactors(card({ targets: [PIP_TOKEN, OGRE_TOKEN] }));

		expect(reactors.map((reactor) => reactor.actor.name)).toEqual(['Pip']);
		expect(reactors[0]?.targetTokenUuid).toBe(PIP_TOKEN);
	});

	it('lists nobody on a miss', () => {
		expect(defendReactors(card({ isMiss: true }))).toEqual([]);
	});

	it('lists nobody on a card that cannot take a Defend', () => {
		expect(defendReactors(card({ defends: undefined }))).toEqual([]);
	});

	it('lists nobody on a card that deals no damage', () => {
		expect(defendReactors(card({ totalDamage: 0 }))).toEqual([]);
	});

	it('lists the hero on a card that deals damage', () => {
		expect(defendReactors(card({ totalDamage: 6 }))).toHaveLength(1);
	});

	it('drops a hero whose damage is applied', () => {
		expect(defendReactors(card({ damageAppliedTo: [PIP_TOKEN] }))).toEqual([]);
	});

	it('keeps a hero whose damage is applied when they Defended, with their Defend', () => {
		const reactors = defendReactors(
			card({ damageAppliedTo: [PIP_TOKEN], defends: [defendRecord(PIP_TOKEN)] }),
		);

		expect(reactors[0]?.defend?.armor).toBe(3);
	});

	it('lists an ally who can Interpose for a target, but not for someone the attack misses', () => {
		const reactors = defendReactors(
			card({
				incomingReactions: [interpose('i1', PIP_TOKEN), interpose('i2', OGRE_TOKEN)],
			}),
		);

		const bramReactor = reactors.find((reactor) => reactor.actor.name === 'Bram');
		expect(bramReactor?.targetTokenUuid).toBeNull();
		expect(bramReactor?.interposes.map((entry) => entry.id)).toEqual(['i1']);
	});

	it('drops a used Interpose', () => {
		const used = { ...interpose('i1', PIP_TOKEN), used: true };
		const reactors = defendReactors(card({ incomingReactions: [used] }));

		expect(reactors.map((reactor) => reactor.actor.name)).toEqual(['Pip']);
	});
});

describe('attackCannotBeDefended', () => {
	it('is true when the attacker is Latched', () => {
		const latched = { statuses: new Set([STATUS_EFFECT_IDS.latched]) };
		globals().game.actors = { get: vi.fn(() => latched) };

		expect(attackCannotBeDefended(card({}, { actor: 'stirge' }))).toBe(true);
	});

	it('is false when Latched on the attacker is dormant', () => {
		const dormant = {
			statuses: new Set([STATUS_EFFECT_IDS.latched]),
			system: { dormantConditions: new Set([STATUS_EFFECT_IDS.latched]) },
		};
		globals().game.actors = { get: vi.fn(() => dormant) };

		expect(attackCannotBeDefended(card({}, { actor: 'stirge' }))).toBe(false);
	});

	it('is false for any other attacker', () => {
		globals().game.actors = { get: vi.fn(() => ({ statuses: new Set() })) };

		expect(attackCannotBeDefended(card({}, { actor: 'ogre' }))).toBe(false);
	});
});

describe('reactorCannotUseReason', () => {
	const stopped = (actions: string[]) => ({
		system: { cannotUse: [{ actions, source: 'Heavy Chains' }] },
	});
	const reactor = (actor: object, { target = true, interposes = 0 } = {}) =>
		({
			actor,
			targetTokenUuid: target ? 'Scene.s.Token.t' : null,
			interposes: Array.from({ length: interposes }, (_, i) => ({ id: `e${i}` })),
			defend: null,
		}) as never;

	it('gives the reason when every way the hero has is stopped', () => {
		expect(reactorCannotUseReason(reactor(stopped(['defend'])))).toBe(
			'Heavy Chains: you cannot use Defend.',
		);
		expect(
			reactorCannotUseReason(reactor(stopped(['interpose']), { target: false, interposes: 1 })),
		).toBe('Heavy Chains: you cannot use Interpose.');
		expect(
			reactorCannotUseReason(reactor(stopped(['defend', 'interpose']), { interposes: 1 })),
		).toBe('Heavy Chains: you cannot use Interpose.');
	});

	it('gives no reason while the hero still has a way that is not stopped', () => {
		expect(reactorCannotUseReason(reactor(stopped(['defend']), { interposes: 1 }))).toBeNull();
		expect(reactorCannotUseReason(reactor(stopped(['interpose']), { interposes: 1 }))).toBeNull();
		expect(reactorCannotUseReason(reactor({ system: {} }))).toBeNull();
	});

	describe('with a row that has its own Interpose and starts a Form first', () => {
		const ROW_ITEM = 'Actor.tessa.Item.windborne';
		const fearsome = {
			id: 'fearsome',
			uuid: 'Actor.tessa.Item.fearsome',
			name: 'Fearsome Beast',
			type: 'feature',
			system: { identifier: 'fearsome-beast', featureType: 'class' },
			effects: [{ transfer: false, system: { transformation: { creatureChoice: 'none' } } }],
		};
		const windborne = {
			id: 'windborne',
			type: 'defendOption',
			parentDocument: { uuid: ROW_ITEM },
			items: [{ identifier: 'fearsome-beast' }],
		};
		/** Tessa in Beast of Nightmares, whose Cannot use stops Defend and Interpose. */
		const inNightmares = (more: object[] = []) => ({
			rules: [windborne],
			items: [fearsome],
			effects: [
				{ id: 'nightmare', active: true, system: { form: { creature: { name: 'Nightmare' } } } },
			],
			system: {
				cannotUse: [
					{ actions: ['defend', 'interpose'], source: 'Beast of Nightmares', formId: 'nightmare' },
					...more,
				],
			},
		});
		const withRow = (actor: object) =>
			({
				actor,
				targetTokenUuid: null,
				interposes: [{ id: 'w1', source: 'rule', ruleId: 'windborne', itemUuid: ROW_ITEM }],
				defend: null,
			}) as never;

		it('keeps the button open, because that row ends the Form first', () => {
			expect(reactorCannotUseReason(withRow(inNightmares()))).toBeNull();
		});

		it('greys the button when something other than the Form stops the row', () => {
			const chains = { actions: ['interpose'], source: 'Heavy Chains' };

			expect(reactorCannotUseReason(withRow(inNightmares([chains])))).toBe(
				'Beast of Nightmares: you cannot use Interpose.',
			);
		});
	});
});
