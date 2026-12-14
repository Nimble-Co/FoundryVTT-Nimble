import type { Mock } from 'vitest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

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

import { SYSTEM_ID, systemHookName } from '#system';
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
	});

	describe('a miss', () => {
		const miss = (attacker: { actor: object }, target: object) => ({
			sourceItem: { name: 'Club' },
			sourceActor: attacker.actor,
			targetActor: target,
			card: { id: 'miss-card' },
			isCritical: false,
			isMiss: true,
		});

		it('reaches every other creature on the scene of the attacker, once each, with both tokens', async () => {
			const goblin = creature('npc');
			const bard = creature();
			const fighter = creature();
			const [goblinToken, bardToken, fighterToken] = onScene(
				goblin.actor,
				bard.actor,
				fighter.actor,
				bard.actor,
			);
			Object.assign(goblin.actor, { token: goblinToken });

			handlers.get(systemHookName('attackMissed'))?.(miss(goblin, fighter.actor));
			await settle();

			expect(goblin.rule.onCreatureMissed).not.toHaveBeenCalled();
			expect(bard.rule.onCreatureMissed).toHaveBeenCalledTimes(1);
			expect(bard.rule.onCreatureMissed).toHaveBeenCalledWith(
				expect.objectContaining({
					actor: bard.actor,
					token: bardToken,
					attackerToken: goblinToken,
					sourceActor: goblin.actor,
					targetActor: fighter.actor,
					card: { id: 'miss-card' },
				}),
			);
			expect(fighter.rule.onCreatureMissed).toHaveBeenCalledWith(
				expect.objectContaining({ actor: fighter.actor, token: fighterToken }),
			);
		});

		it('reaches no one when the attacker has no token', async () => {
			const goblin = creature('npc');
			const bard = creature();
			onScene(bard.actor);

			handlers.get(systemHookName('attackMissed'))?.(miss(goblin, bard.actor));
			await settle();

			expect(bard.rule.onCreatureMissed).not.toHaveBeenCalled();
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
