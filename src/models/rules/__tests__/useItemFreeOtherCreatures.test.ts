import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import type { UseItemFreeRule as UseItemFreeRuleClass } from '../useItemFree.js';

const useItemForFree = vi.fn(async (..._args: unknown[]) => true);
const offerFreeUse = vi.fn(async (..._args: unknown[]) => true);

let UseItemFreeRule: typeof UseItemFreeRuleClass;

async function loadRule(): Promise<void> {
	vi.resetModules();
	vi.doMock('#utils/actor/useItemForFree.js', () => ({ useItemForFree }));
	vi.doMock('#utils/isActiveGM.js', () => ({ isActiveGM: () => true }));
	vi.doMock('#utils/useItemFree/offerFreeUse.js', () => ({ offerFreeUse }));
	vi.doMock('#utils/chargePool/ruleChargeGate.js', () => ({ hasRuleCharge: () => true }));
	({ UseItemFreeRule } = await import('../useItemFree.js'));
}

const GRID = { isGridless: true, size: 100 };
const FRIENDLY = 1;
const HOSTILE = -1;

function token(uuid: string, spacesAway: number, disposition: number) {
	// On a gridless scene, an adjacent token is 1 space away.
	const x = spacesAway === 0 ? 0 : 100 + (spacesAway - 1) * 100;
	return { uuid, x, y: 0, width: 1, height: 1, disposition, parent: { grid: GRID } };
}

const VICIOUS_MOCKERY = {
	id: 'i-vm',
	uuid: 'Actor.songweaver.Item.i-vm',
	name: 'Vicious Mockery',
	img: 'vm.webp',
	type: 'spell',
	flags: {},
	system: { identifier: 'vicious-mockery' },
};

function creature(name: string, type: string, own: ReturnType<typeof token>) {
	const actor = Object.create(Actor.prototype) as Record<string, unknown>;
	return Object.assign(actor, {
		type,
		name,
		uuid: `Actor.${name}`,
		getDomain: () => new Set(),
		items: [VICIOUS_MOCKERY],
		token: own,
	});
}

let ruleCount = 0;

function freeRule(actor: object, fields: Record<string, unknown>): UseItemFreeRuleClass {
	ruleCount += 1;
	const rule = new UseItemFreeRule({ type: 'useItemFree' } as never, { strict: false });
	const item = {
		actor,
		isEmbedded: true,
		name: 'Opportunistic Snark',
		img: 'snark.webp',
		uuid: `Actor.songweaver.Item.feature-${ruleCount}`,
		getDomain: () => new Set(),
	};
	Object.defineProperty(rule, 'parent', { value: item, configurable: true });
	Object.assign(rule, {
		id: `rule-${ruleCount}`,
		label: '',
		uses: 'item',
		itemIdentifier: 'vicious-mockery',
		how: 'button',
		freeOf: ['uses', 'mana'],
		manaAtLeast: 0,
		upcast: false,
		disabled: false,
		chooseOne: '',
		cardText: '',
		predicate: new Predicate({} as never),
		...fields,
	});
	return rule;
}

type Missed = Parameters<UseItemFreeRuleClass['onCreatureMissed']>[0];
type Died = Parameters<UseItemFreeRuleClass['onMinionDied']>[0];

const offerOf = (index = 0) =>
	offerFreeUse.mock.calls[index] as [Record<string, unknown>, unknown] | undefined;

describe('UseItemFreeRule: triggers that other creatures hear', () => {
	beforeEach(async () => {
		useItemForFree.mockClear();
		offerFreeUse.mockClear();
		await loadRule();
	});

	describe('an enemy misses', () => {
		function sawMiss(spacesAway: number, attackerSide = HOSTILE) {
			const songweaver = creature(
				'songweaver',
				'character',
				token('Scene.s.Token.songweaver', 0, FRIENDLY),
			);
			const goblinToken = token('Scene.s.Token.goblin', spacesAway, attackerSide);
			const goblin = creature('goblin', 'npc', goblinToken);
			const context = {
				sourceItem: { name: 'Club' },
				sourceActor: goblin,
				targetActor: {},
				card: { id: 'miss-card' },
				isCritical: false,
				isMiss: true,
				actor: songweaver,
				token: songweaver.token,
				attackerToken: goblinToken,
			} as unknown as Missed;
			return { songweaver, context };
		}

		const snark = (songweaver: object, fields: Record<string, unknown> = {}) =>
			freeRule(songweaver, { triggers: ['onEnemyMiss'], enemyWithin: 12, ...fields });

		it('puts a button on the miss card when the enemy is within the range', async () => {
			const { songweaver, context } = sawMiss(12);

			await snark(songweaver).onCreatureMissed(context);

			const [offer, host] = offerOf() ?? [];
			expect(host).toEqual({ cardId: 'miss-card' });
			expect(offer).toMatchObject({
				holder: { uuid: 'Actor.songweaver', name: 'songweaver' },
				items: [{ identifier: 'vicious-mockery', name: 'Vicious Mockery' }],
				free: {
					reason: {
						data: {
							trigger: {
								key: 'NIMBLE.rules.useItemFree.reasons.onEnemyMiss',
								data: { spaces: '12' },
							},
						},
					},
				},
			});
		});

		it('gives a button for each miss on one card, and one for a miss heard twice', async () => {
			const { songweaver, context } = sawMiss(3);
			const rule = snark(songweaver);
			const otherGoblin = token('Scene.s.Token.goblin-2', 4, HOSTILE);
			const secondMiss = {
				...context,
				sourceActor: creature('goblin-2', 'npc', otherGoblin),
				attackerToken: otherGoblin,
			} as unknown as Missed;

			await Promise.all([rule.onCreatureMissed(context), rule.onCreatureMissed(secondMiss)]);
			await rule.onCreatureMissed({ ...context } as Missed);

			expect(offerFreeUse).toHaveBeenCalledTimes(2);
		});

		it('gives no button for an enemy beyond the range, or for an ally', async () => {
			const far = sawMiss(13);
			await snark(far.songweaver).onCreatureMissed(far.context);
			const ally = sawMiss(2, FRIENDLY);
			await snark(ally.songweaver).onCreatureMissed(ally.context);

			expect(offerFreeUse).not.toHaveBeenCalled();
		});

		it('with a range of 0, hears an enemy at any distance', async () => {
			const { songweaver, context } = sawMiss(60);

			await snark(songweaver, { enemyWithin: 0 }).onCreatureMissed(context);

			expect(offerFreeUse).toHaveBeenCalledTimes(1);
		});

		it('at the enemy: the use targets the token of the enemy that missed', async () => {
			const { songweaver, context } = sawMiss(3);

			await snark(songweaver, { atEnemy: true }).onCreatureMissed(context);
			const plain = sawMiss(3);
			await snark(plain.songweaver).onCreatureMissed(plain.context);

			expect(offerOf(0)?.[0].free).toMatchObject({ targets: ['Scene.s.Token.goblin'] });
			expect(offerOf(1)?.[0].free).not.toHaveProperty('targets');
		});

		it('with a damage multiplier, the use deals that many times the damage; 1 adds nothing', async () => {
			const { songweaver, context } = sawMiss(3);

			await snark(songweaver, { damageMultiplier: 2 }).onCreatureMissed(context);
			const plain = sawMiss(3);
			await snark(plain.songweaver, { damageMultiplier: 1 }).onCreatureMissed(plain.context);

			expect(offerOf(0)?.[0].free).toMatchObject({ damageMultiplier: 2 });
			expect(offerOf(1)?.[0].free).not.toHaveProperty('damageMultiplier');
		});

		it('as a reaction, the use spends its actions and its line says Reaction', async () => {
			const { songweaver, context } = sawMiss(3);

			await snark(songweaver, { asReaction: true }).onCreatureMissed(context);
			const plain = sawMiss(3);
			await snark(plain.songweaver).onCreatureMissed(plain.context);

			expect(offerOf(0)?.[0].free).toMatchObject({
				spendsAction: true,
				actionCost: 1,
				reaction: true,
				reason: { key: 'NIMBLE.rules.useItemFree.reactionLine' },
			});
			expect(offerOf(1)?.[0].free).not.toHaveProperty('spendsAction');
			expect(offerOf(1)?.[0].free).not.toHaveProperty('reaction');
			expect(offerOf(1)?.[0].free).toMatchObject({
				reason: { key: 'NIMBLE.rules.useItemFree.cardLine' },
			});
		});

		it('at once, uses the item with the target, the multiplier and the action', async () => {
			const { songweaver, context } = sawMiss(3);
			const rule = snark(songweaver, {
				how: 'atOnce',
				atEnemy: true,
				damageMultiplier: 2,
				asReaction: true,
			});

			await rule.onCreatureMissed(context);

			expect(useItemForFree.mock.calls[0]?.[2]).toMatchObject({
				targets: ['Scene.s.Token.goblin'],
				damageMultiplier: 2,
				spendsAction: true,
				reaction: true,
			});
		});

		it('shows its fields only for the trigger they are for', () => {
			const schema = UseItemFreeRule.defineSchema() as unknown as Record<
				string,
				{ initial?: unknown; options?: { showWhen?: (data: object) => boolean } }
			>;
			const shows = (field: string, triggers: string[]) =>
				schema[field].options?.showWhen?.({ triggers });

			expect(schema.enemyWithin.initial).toBe(0);
			expect(schema.atEnemy.initial).toBe(false);
			expect(schema.damageMultiplier.initial).toBe(1);
			expect(schema.asReaction.initial).toBe(false);
			expect(shows('enemyWithin', ['onEnemyMiss'])).toBe(true);
			expect(shows('enemyWithin', ['onHit'])).toBe(false);
			expect(shows('atEnemy', ['onEnemyMiss'])).toBe(true);
			expect(shows('atEnemy', ['onMinionDeath'])).toBe(false);
		});
	});

	describe('a minion dies', () => {
		const shadowmancer = () =>
			creature('shadowmancer', 'character', token('Scene.s.Token.sm', 0, FRIENDLY));
		const vengefulBlast = (actor: object) => freeRule(actor, { triggers: ['onMinionDeath'] });

		function died(actor: object, death: object, cardId?: string): Died {
			return {
				actor,
				minion: { type: 'minion', name: 'Skeleton' },
				...(cardId ? { cardId } : {}),
				death,
			} as unknown as Died;
		}

		it('puts a button on the card of the damage that killed it', async () => {
			const actor = shadowmancer();

			await vengefulBlast(actor).onMinionDied(died(actor, {}, 'blast-card'));

			const [offer, host] = offerOf() ?? [];
			expect(host).toEqual({ cardId: 'blast-card' });
			expect(offer).toMatchObject({
				free: {
					of: ['uses', 'mana'],
					reason: { data: { trigger: { key: 'NIMBLE.rules.useItemFree.reasons.onMinionDeath' } } },
				},
			});
		});

		it('gives one button for each minion that dies by one card', async () => {
			const actor = shadowmancer();
			const rule = vengefulBlast(actor);

			await Promise.all([
				rule.onMinionDied(died(actor, {}, 'area-card')),
				rule.onMinionDied(died(actor, {}, 'area-card')),
			]);

			expect(offerFreeUse).toHaveBeenCalledTimes(2);
		});

		it('with no card, every creature that hears the death puts its line on one card', async () => {
			const first = shadowmancer();
			const second = shadowmancer();
			const death = {};

			await vengefulBlast(first).onMinionDied(died(first, death));
			await vengefulBlast(second).onMinionDied(died(second, death));

			const hostOf = (index: number) => offerOf(index)?.[1] as { moment: { key: string } };
			expect(hostOf(0).moment.key).toBe(hostOf(1).moment.key);
		});

		it('is heard only by the creature it reached', async () => {
			const actor = shadowmancer();

			await vengefulBlast(actor).onMinionDied(died(shadowmancer(), {}, 'card'));

			expect(offerFreeUse).not.toHaveBeenCalled();
		});
	});
});
