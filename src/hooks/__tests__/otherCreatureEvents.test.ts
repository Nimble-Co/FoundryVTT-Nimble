import type { Mock } from 'vitest';
import { afterEach, beforeAll, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { CreatureMissedContext } from '../../models/rules/base.js';

const handlers = new Map<string, (...args: unknown[]) => void>();

vi.stubGlobal('Hooks', {
	on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
		handlers.set(event, handler);
		return 1;
	}),
	once: vi.fn(),
	off: vi.fn(),
	call: vi.fn(),
	callAll: vi.fn(),
});

vi.stubGlobal('game', {
	settings: { get: vi.fn().mockReturnValue(true) },
	user: { id: 'gm', isGM: true },
	users: { activeGM: { id: 'gm' } },
	scenes: { get: () => undefined },
});

Object.assign((globalThis as unknown as { foundry: { utils: object } }).foundry.utils, {
	hasProperty: (target: object, path: string) =>
		path
			.split('.')
			.reduce<unknown>(
				(cursor, key) =>
					cursor && typeof cursor === 'object' && key in cursor
						? (cursor as Record<string, unknown>)[key]
						: undefined,
				target,
			) !== undefined,
});

import { SYSTEM_ID } from '#system';
import registerRuleEventDispatch from '../ruleEventDispatch.js';

interface ObserverRule {
	onCreatureMissed: Mock;
	onMinionDied: Mock;
}

const observerRule = (): ObserverRule => ({
	onCreatureMissed: vi.fn().mockResolvedValue(undefined),
	onMinionDied: vi.fn().mockResolvedValue(undefined),
});

function creature(type = 'character') {
	const rule = observerRule();
	return { rule, actor: { type, rules: [rule] } };
}

function onScene(...actors: object[]) {
	const scene = { tokens: [] as object[] };
	const tokens = actors.map((actor) => ({ actor, parent: scene }));
	scene.tokens.push(...tokens);
	return tokens;
}

async function settle(): Promise<void> {
	for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

describe('events that other creatures hear', () => {
	beforeAll(() => {
		registerRuleEventDispatch();
	});

	afterEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal('fromUuidSync', () => null);
	});

	describe('a miss', () => {
		interface StagedToken {
			id: string;
			uuid: string;
			actor: object;
			parent: object;
		}

		const gameStub = game as unknown as Record<string, unknown>;

		/** Tokens on one scene, which the game and the uuids find. */
		function stage(...placed: [string, object][]): StagedToken[] {
			const tokens = [] as unknown as StagedToken[] & { get(id: string): StagedToken | undefined };
			const scene = { id: 'scene', tokens };
			tokens.get = (id) => tokens.find((token) => token.id === id);
			for (const [id, actor] of placed) {
				tokens.push({ id, uuid: `Scene.scene.Token.${id}`, actor, parent: scene });
			}
			gameStub.scenes = { get: (id: string) => (id === 'scene' ? scene : undefined) };
			vi.stubGlobal('fromUuidSync', (uuid: string) => tokens.find((token) => token.uuid === uuid));
			return tokens;
		}

		const itemCard = (attacker: string, targets: string[], system: object = {}, flags = {}) => ({
			id: `card-${attacker}`,
			type: 'feature',
			speaker: { scene: 'scene', token: attacker },
			flags: { [SYSTEM_ID]: flags },
			system: {
				isMiss: true,
				isCritical: false,
				targets: targets.map((id) => `Scene.scene.Token.${id}`),
				activation: { effects: [] },
				...system,
			},
		});

		const created = async (card: object) => {
			handlers.get('createChatMessage')?.(card, {}, 'gm');
			await settle();
		};

		it('of an item attack reaches every other creature on the attacker scene, once each, with both tokens', async () => {
			const goblin = creature('npc');
			const songweaver = creature();
			const fighter = creature();
			const [goblinToken, songweaverToken, fighterToken] = stage(
				['goblin', goblin.actor],
				['songweaver', songweaver.actor],
				['fighter', fighter.actor],
				['songweaver-2', songweaver.actor],
			);

			await created(itemCard('goblin', ['fighter']));

			expect(goblin.rule.onCreatureMissed).not.toHaveBeenCalled();
			expect(songweaver.rule.onCreatureMissed).toHaveBeenCalledTimes(1);
			expect(songweaver.rule.onCreatureMissed).toHaveBeenCalledWith(
				expect.objectContaining({
					actor: songweaver.actor,
					token: songweaverToken,
					attackerToken: goblinToken,
					sourceActor: goblin.actor,
					targetActor: fighter.actor,
				}),
			);
			expect(fighter.rule.onCreatureMissed).toHaveBeenCalledWith(
				expect.objectContaining({ actor: fighter.actor, token: fighterToken }),
			);
		});

		it('of an opportunity attack is heard too', async () => {
			const goblin = creature('npc');
			const songweaver = creature();
			stage(['goblin', goblin.actor], ['songweaver', songweaver.actor]);

			await created(itemCard('goblin', ['songweaver'], {}, { opportunityAttack: true }));

			expect(songweaver.rule.onCreatureMissed).toHaveBeenCalledTimes(1);
		});

		it('of a minion group is heard once for each member that missed, against each target', async () => {
			const first = creature('minion');
			const second = creature('minion');
			const third = creature('minion');
			const songweaver = creature();
			const fighter = creature();
			const [firstToken, secondToken, thirdToken] = stage(
				['m1', first.actor],
				['m2', second.actor],
				['m3', third.actor],
				['songweaver', songweaver.actor],
				['fighter', fighter.actor],
			);
			const members = new Map([
				['c1', { actor: first.actor, token: firstToken }],
				['c2', { actor: second.actor, token: secondToken }],
				['c3', { actor: third.actor, token: thirdToken }],
			]);
			gameStub.combats = [{ combatants: { get: (id: string) => members.get(id) } }];
			Object.assign(first.actor, { uuid: 'Scene.scene.Token.m1.Actor.a' });
			Object.assign(second.actor, { uuid: 'Scene.scene.Token.m2.Actor.a' });
			Object.assign(third.actor, { uuid: 'Scene.scene.Token.m3.Actor.a' });

			await created({
				id: 'group-card',
				type: 'minionGroupAttack',
				speaker: { scene: 'scene', token: 'm1' },
				flags: {},
				system: {
					targets: ['Scene.scene.Token.fighter'],
					rows: [
						{ memberCombatantId: 'c1', isMiss: true },
						{ memberCombatantId: 'c2', isMiss: false },
						{ memberCombatantId: 'c3', isMiss: true },
					],
				},
			});

			const heard = songweaver.rule.onCreatureMissed.mock.calls.map(([context]) => context);
			expect(heard).toEqual([
				expect.objectContaining({ sourceActor: first.actor, attackerToken: firstToken }),
				expect.objectContaining({ sourceActor: third.actor, attackerToken: thirdToken }),
			]);
			expect(heard.every((context) => context.targetActor === fighter.actor)).toBe(true);
			expect(heard.every((context) => context.sourceItem === null)).toBe(true);
			expect(heard[0]).not.toHaveProperty('isCritical');
			expectTypeOf<CreatureMissedContext['sourceItem']>().toBeNullable();
		});

		it('is not heard for a hit, a crit, or an area', async () => {
			const goblin = creature('npc');
			const songweaver = creature();
			stage(['goblin', goblin.actor], ['songweaver', songweaver.actor]);
			const area = {
				isMiss: true,
				activation: { acquireTargetsFromTemplate: true, template: { shape: 'circle' } },
			};

			await created(itemCard('goblin', ['songweaver'], { isMiss: false }));
			await created(itemCard('goblin', ['songweaver'], { isCritical: true }));
			await created(itemCard('goblin', ['songweaver'], area));

			expect(songweaver.rule.onCreatureMissed).not.toHaveBeenCalled();
		});

		it('is heard when a reroll turns a hit into a miss', async () => {
			const goblin = creature('npc');
			const songweaver = creature();
			stage(['goblin', goblin.actor], ['songweaver', songweaver.actor]);

			handlers.get('updateChatMessage')?.(
				itemCard('goblin', ['songweaver']),
				{ system: { isMiss: true } },
				{},
				'gm',
			);
			await settle();

			expect(songweaver.rule.onCreatureMissed).toHaveBeenCalledTimes(1);
		});

		it('is heard only on the active GM', async () => {
			const goblin = creature('npc');
			const songweaver = creature();
			stage(['goblin', goblin.actor], ['songweaver', songweaver.actor]);
			gameStub.users = { activeGM: { id: 'other-gm' } };

			await created(itemCard('goblin', ['songweaver']));
			gameStub.users = { activeGM: { id: 'gm' } };

			expect(songweaver.rule.onCreatureMissed).not.toHaveBeenCalled();
		});
	});

	describe('a death', () => {
		const zeroHp = { system: { attributes: { hp: { value: 0 } } } };
		const dead = { system: { attributes: { hp: { value: 0, max: 1 } } } };
		const byCard = (cardId: string) => ({ [SYSTEM_ID]: { damageCardId: cardId } });

		it('of a minion reaches every other creature on its scene, with the card of the damage', async () => {
			const minion = creature('minion');
			Object.assign(minion.actor, dead, { uuid: 'Scene.s.Token.m.Actor.m' });
			const shadowmancer = creature();
			const [minionToken] = onScene(minion.actor, shadowmancer.actor);
			Object.assign(minion.actor, { token: minionToken });

			handlers.get('updateActor')?.(minion.actor, zeroHp, byCard('blast-card'));
			await settle();

			expect(minion.rule.onMinionDied).not.toHaveBeenCalled();
			expect(shadowmancer.rule.onMinionDied).toHaveBeenCalledTimes(1);
			expect(shadowmancer.rule.onMinionDied).toHaveBeenCalledWith(
				expect.objectContaining({
					actor: shadowmancer.actor,
					minion: minion.actor,
					cardId: 'blast-card',
				}),
			);
		});

		it('of a creature that is not a minion reaches no one else', async () => {
			const goblin = creature('npc');
			Object.assign(goblin.actor, dead);
			const shadowmancer = creature();
			const [goblinToken] = onScene(goblin.actor, shadowmancer.actor);
			Object.assign(goblin.actor, { token: goblinToken });

			handlers.get('updateActor')?.(goblin.actor, zeroHp, byCard('card'));
			await settle();

			expect(shadowmancer.rule.onMinionDied).not.toHaveBeenCalled();
		});

		it('of a minion with no card of damage still reaches the others, with no card', async () => {
			const minion = creature('minion');
			Object.assign(minion.actor, dead);
			const shadowmancer = creature();
			const [, shadowToken] = onScene(minion.actor, shadowmancer.actor);
			Object.assign(minion.actor, {
				getActiveTokens: () => [{ parent: shadowToken.parent }],
			});

			handlers.get('updateActor')?.(minion.actor, zeroHp, {});
			await settle();

			const [context] = shadowmancer.rule.onMinionDied.mock.calls[0] as [Record<string, unknown>];
			expect(context.cardId).toBeUndefined();
		});
	});
});
