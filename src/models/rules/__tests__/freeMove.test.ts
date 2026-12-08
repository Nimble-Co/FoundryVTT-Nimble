import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Mock } from 'vitest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID, systemHookName } from '#system';
import { resolveMoveDistance } from '../../../utils/movement/resolveMoveDistance.js';
import type { FreeMoveRule as FreeMoveRuleType } from '../freeMove.js';

// tests/setup.ts loads the rules config, so this rule and its imports are
// cached before the mocks below register. Load a fresh copy that sees them.
let FreeMoveRule: typeof FreeMoveRuleType;
beforeAll(async () => {
	vi.resetModules();
	({ FreeMoveRule } = await import('../freeMove.js'));
});

const postMovementOfferCard = vi.fn(async (_input: unknown) => ({ id: 'card' }) as unknown);
const offerHosts: unknown[] = [];
vi.mock('../../../utils/movement/postMovementOfferCard.js', () => ({
	postMovementOfferCard: (input: unknown) => postMovementOfferCard(input),
	offerMovement: async (input: { reason: unknown }, host: unknown) => {
		offerHosts.push(host);
		const { cardEventText } = await import('#utils/chat/cardEvents.js');
		const reason =
			typeof input.reason === 'string' ? input.reason : cardEventText(input.reason as never);
		return !!(await postMovementOfferCard({ ...input, reason }));
	},
}));

const distances = new Map<string, number>();
vi.mock('../../../utils/movement/spacesBetween.js', () => ({
	spacesBetween: (a: { id: string }, b: { id: string }) =>
		distances.get(`${a.id}>${b.id}`) ?? Number.POSITIVE_INFINITY,
}));

const { FRIENDLY, HOSTILE, NEUTRAL } = { FRIENDLY: 1, HOSTILE: -1, NEUTRAL: 0 };

interface MockToken {
	id: string;
	uuid: string;
	name: string;
	disposition: number;
	hidden: boolean;
	actor: unknown;
	parent: { tokens: MockToken[] };
}

function makeScene() {
	const scene = { tokens: [] as MockToken[] };
	const addToken = (id: string, overrides: Partial<MockToken> = {}): MockToken => {
		const token: MockToken = {
			id,
			uuid: `Scene.s.Token.${id}`,
			name: id,
			disposition: FRIENDLY,
			hidden: false,
			actor: { id: `actor-${id}` },
			parent: scene,
			...overrides,
		};
		scene.tokens.push(token);
		return token;
	};
	return { scene, addToken };
}

interface Harness {
	rule: FreeMoveRuleType;
	actor: Record<string, unknown>;
	item: Record<string, unknown>;
	heroToken: MockToken | null;
	addToken: (id: string, overrides?: Partial<MockToken>) => MockToken;
}

function makeRule(
	config: Record<string, unknown> = {},
	options: {
		isEmbedded?: boolean;
		predicate?: (domain: Set<string>) => boolean;
		withToken?: boolean;
		pool?: number;
		actorType?: string;
	} = {},
): Harness {
	const { addToken } = makeScene();
	const poolItem =
		options.pool === undefined
			? null
			: {
					id: 'pool-item',
					name: 'Thrill',
					flags: { nimble: { chargePools: { thrill: { current: options.pool, max: 2 } } } },
					rules: new Map([
						[
							'pool-rule',
							{
								type: 'chargePool',
								disabled: false,
								id: 'thrill',
								identifier: 'thrill',
								scope: 'item',
								max: '2',
								initial: 'max',
								recoveries: [],
							},
						],
					]),
					update: vi.fn(async () => undefined),
				};
	const actor: Record<string, unknown> = {
		id: 'hero-actor',
		name: 'Hero',
		type: options.actorType ?? 'character',
		flags: {},
		getDomain: () => new Set<string>(['self:ready']),
		getRollData: () => ({}),
		items: {
			contents: poolItem ? [poolItem] : [],
			get: (id: string) => (poolItem && id === poolItem.id ? poolItem : undefined),
		},
		update: vi.fn(async () => undefined),
	};
	const heroToken = options.withToken === false ? null : addToken('hero', { actor, name: 'Hero' });
	// The canvas is not ready here: the rule must find the token another way.
	actor.getActiveTokens = () => [];
	actor.getDependentTokens = () => (heroToken ? [heroToken] : []);

	const item: Record<string, unknown> = {
		isEmbedded: options.isEmbedded ?? true,
		actor,
		name: 'Swift Step',
		img: 'icons/step.webp',
		uuid: 'Actor.hero-actor.Item.step',
		getDomain: () => new Set<string>(),
	};

	const rule = new FreeMoveRule({ type: 'freeMove' } as never, {
		parent: item as unknown as foundry.abstract.DataModel.Any,
		strict: false,
	});
	Object.assign(rule, {
		trigger: 'onActivation',
		poolIdentifier: '',
		chargePoolGainIdentifier: '',
		distance: '@speed',
		recipient: 'self',
		within: 12,
		direction: 'any',
		ignoresDifficultTerrain: false,
		chargePoolIdentifier: '',
		whisper: false,
		disabled: false,
		id: 'rule-1',
		label: '',
		...config,
	});
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	const predicate = options.predicate;
	Object.defineProperty(rule, 'predicate', {
		get: () => (predicate ? { size: 1, test: predicate } : { size: 0 }),
		configurable: true,
	});
	return { rule, actor, item, heroToken, addToken };
}

type OfferInput = {
	actor: unknown;
	token: MockToken | null;
	name: string;
	image: string;
	reason: string;
	node: Record<string, unknown>;
	recipients: 'self' | string[];
	whisper: boolean;
};

function lastOffer(): OfferInput {
	return postMovementOfferCard.mock.calls.at(-1)?.[0] as OfferInput;
}

function activate(harness: Harness, sourceItem: unknown = harness.item) {
	return harness.rule.onItemActivated({
		sourceItem,
		sourceActor: harness.actor,
		card: null,
	} as never);
}

describe('FreeMoveRule', () => {
	beforeEach(() => {
		postMovementOfferCard.mockClear();
		distances.clear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe('schema', () => {
		let schema: Record<
			string,
			{ initial?: unknown; choices?: unknown; options?: Record<string, unknown> }
		> = {};
		beforeAll(() => {
			schema = FreeMoveRule.defineSchema() as unknown as typeof schema;
		});

		it('defines every field with its default', () => {
			expect(schema.trigger?.initial).toBe('onActivation');
			expect(schema.trigger?.choices).toEqual([
				'onActivation',
				'onPoolGain',
				'onChargePoolGain',
				'onInitiativeRolled',
				'onTurnStart',
				'onCritReceived',
				'afterPoolDiceToMax',
				'onCritThrough',
				'onRangedWeaponAttack',
				'onWound',
				'onTransform',
				'onChangeForm',
				'onReturnToNormal',
				'onEndTransformation',
			]);
			expect(schema.poolIdentifier?.initial).toBe('');
			expect(schema.chargePoolGainIdentifier?.initial).toBe('');
			expect(schema.distance?.initial).toBe('@speed');
			expect(schema.recipient?.initial).toBe('self');
			expect(schema.recipient?.choices).toEqual(['self', 'allies', 'selfAndAllies']);
			expect(schema.within?.initial).toBe(12);
			expect(schema.direction?.initial).toBe('any');
			expect(schema.direction?.choices).toEqual(['any', 'away', 'toward']);
			expect(schema.ignoresDifficultTerrain?.initial).toBe(false);
			expect(schema.chargePoolIdentifier?.initial).toBe('');
			expect(schema.whisper?.initial).toBe(false);
			expect(schema.chooseOne?.initial).toBe('');
			expect(schema.type?.initial).toBe('freeMove');
		});

		it('uses the pool pickers and the formula widget', () => {
			expect(schema.poolIdentifier?.options?.widget).toBe('dicePoolPicker');
			expect(schema.chargePoolGainIdentifier?.options?.widget).toBe('chargePoolPicker');
			expect(schema.chargePoolIdentifier?.options?.widget).toBe('chargePoolPicker');
			expect(schema.distance?.options?.widget).toBe('formula');
		});

		it('shows the pool only for onPoolGain and the range only for allies', () => {
			const poolShow = schema.poolIdentifier?.options?.showWhen as (d: object) => boolean;
			expect(poolShow({ trigger: 'onPoolGain' })).toBe(true);
			expect(poolShow({ trigger: 'onChargePoolGain' })).toBe(false);
			expect(poolShow({ trigger: 'onTurnStart' })).toBe(false);
			const chargeShow = schema.chargePoolGainIdentifier?.options?.showWhen as (
				d: object,
			) => boolean;
			expect(chargeShow({ trigger: 'onChargePoolGain' })).toBe(true);
			expect(chargeShow({ trigger: 'onPoolGain' })).toBe(false);
			const withinShow = schema.within?.options?.showWhen as (d: object) => boolean;
			expect(withinShow({ recipient: 'self' })).toBe(false);
			expect(withinShow({ recipient: 'allies' })).toBe(true);
			expect(withinShow({ recipient: 'selfAndAllies' })).toBe(true);
		});

		it('is a move for free by default, or a teleport', () => {
			expect(schema.kind?.initial).toBe('free');
			expect(Object.keys(schema.kind?.choices as object)).toEqual(['free', 'teleport']);
			expect(schema.sightOnly?.initial).toBe(false);
		});

		it('shows the sight setting only for a teleport, and difficult terrain only for a move', () => {
			const sightShow = schema.sightOnly?.options?.showWhen as (d: object) => boolean;
			expect(sightShow({ kind: 'teleport' })).toBe(true);
			expect(sightShow({ kind: 'free' })).toBe(false);
			const terrainShow = schema.ignoresDifficultTerrain?.options?.showWhen as (
				d: object,
			) => boolean;
			expect(terrainShow({ kind: 'free' })).toBe(true);
			expect(terrainShow({ kind: 'teleport' })).toBe(false);
		});

		it('shows the direction only when allies move', () => {
			const directionShow = schema.direction?.options?.showWhen as (d: object) => boolean;
			expect(directionShow({ recipient: 'self' })).toBe(false);
			expect(directionShow({ recipient: 'allies' })).toBe(true);
			expect(directionShow({ recipient: 'selfAndAllies' })).toBe(true);
		});
	});

	it('lists in the grants group with a description', () => {
		expect(FreeMoveRule.group).toBe('grants');
		expect(FreeMoveRule.description).toBe('NIMBLE.rules.freeMove.description');
	});

	describe('guards', () => {
		it('does not fire when the item is not embedded on an actor', async () => {
			await activate(makeRule({}, { isEmbedded: false }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does not fire when disabled', async () => {
			await activate(makeRule({ disabled: true }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('fires only when the predicate passes', async () => {
			await activate(makeRule({}, { predicate: () => false }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
			await activate(makeRule({}, { predicate: (domain) => domain.has('self:ready') }));
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
		});

		it('posts nothing when the actor has no token', async () => {
			await activate(makeRule({}, { withToken: false }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('onActivation', () => {
		it('offers a Free Move with the rule settings when its own item is used', async () => {
			const harness = makeRule({
				distance: '@dexterity',
				direction: 'away',
				ignoresDifficultTerrain: true,
			});
			await activate(harness);

			const offer = lastOffer();
			expect(offer.actor).toBe(harness.actor);
			expect(offer.token).toBe(harness.heroToken);
			expect(offer.name).toBe('Swift Step');
			expect(offer.image).toBe('icons/step.webp');
			expect(offer.recipients).toBe('self');
			expect(offer.node).toEqual({
				kind: 'free',
				distance: '@dexterity',
				direction: 'away',
				ignoreDifficultTerrain: true,
			});
			expect(offer.reason).toContain('Swift Step');
		});

		it('gives its move the Choose one name of its creature', async () => {
			const harness = makeRule({ chooseOne: ' swiftshift ' });
			harness.actor.uuid = 'Actor.hero-actor';
			await activate(harness);

			expect(lastOffer()).toMatchObject({
				choice: { name: 'swiftshift', holderUuid: 'Actor.hero-actor' },
			});
		});

		it('gives its move no choice when Choose one is empty', async () => {
			await activate(makeRule());

			expect(lastOffer()).not.toHaveProperty('choice');
		});

		it('offers a teleport with its range and sight setting', async () => {
			await activate(makeRule({ kind: 'teleport', distance: '6', sightOnly: true }));
			expect(lastOffer().node).toEqual({
				kind: 'teleport',
				distance: '6',
				direction: 'any',
				ignoreDifficultTerrain: true,
				sightOnly: true,
			});
		});

		it('makes no offer from an effect that has no item', async () => {
			const harness = makeRule();
			Object.setPrototypeOf(harness.actor, Actor.prototype);
			const effect = {
				documentName: 'ActiveEffect',
				name: 'Haste',
				uuid: 'Actor.hero-actor.ActiveEffect.haste',
				parent: harness.actor,
				target: harness.actor,
				origin: null,
			};
			Object.defineProperty(harness.rule, 'parent', { get: () => effect, configurable: true });

			await activate(harness, {});

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('posts a card for everyone by default', async () => {
			await activate(makeRule());
			expect(lastOffer().whisper).toBe(false);
		});

		it('posts a whispered card when the rule whispers', async () => {
			await activate(makeRule({ whisper: true }));
			expect(lastOffer().whisper).toBe(true);
		});

		it('titles the card with the rule label when it has one', async () => {
			await activate(makeRule({ label: 'Advance!' }));
			expect(lastOffer().name).toBe('Advance!');
			expect(lastOffer().reason).toContain('Swift Step');
		});

		it('does not fire when another item is used', async () => {
			const harness = makeRule();
			await activate(harness, { uuid: 'Actor.hero-actor.Item.other' });
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('uses the speaker token of the activation card', async () => {
			const harness = makeRule();
			const other = harness.addToken('hero-2', { actor: harness.actor });
			const fromUuidSync = vi.fn((uuid: string) =>
				uuid === 'Scene.s.Token.hero-2' ? other : null,
			);
			vi.stubGlobal('fromUuidSync', fromUuidSync);
			await harness.rule.onItemActivated({
				sourceItem: harness.item,
				sourceActor: harness.actor,
				card: { speaker: { scene: 's', token: 'hero-2' } },
			} as never);
			expect(lastOffer().token).toBe(other);
		});

		it('ignores the event when set to another trigger', async () => {
			await activate(makeRule({ trigger: 'onTurnStart' }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('onCritThrough', () => {
		const weapon = { uuid: 'Actor.hero-actor.Item.dagger' };
		const attackCard = (isCritical: boolean, originUuid = 'Actor.hero-actor.Item.step') => ({
			id: 'attack',
			system: { isCritical, isMiss: false },
			flags: { [SYSTEM_ID]: { origin: { uuid: originUuid, identifier: '' } } },
		});

		it('puts a move on the card of a crit made through its item', async () => {
			const harness = makeRule({ trigger: 'onCritThrough', distance: '4' });
			const card = attackCard(true);
			offerHosts.length = 0;
			await harness.rule.onItemActivated({
				sourceItem: weapon,
				sourceActor: harness.actor,
				card,
			} as never);

			expect(lastOffer().node).toMatchObject({ kind: 'free', distance: '4' });
			expect(lastOffer().recipients).toBe('self');
			expect(offerHosts.at(-1)).toEqual({ card });
		});

		it('does nothing for a hit that is not a crit, or a crit made another way', async () => {
			const harness = makeRule({ trigger: 'onCritThrough' });
			await harness.rule.onItemActivated({
				sourceItem: weapon,
				sourceActor: harness.actor,
				card: attackCard(false),
			} as never);
			await harness.rule.onItemActivated({
				sourceItem: weapon,
				sourceActor: harness.actor,
				card: attackCard(true, 'Actor.hero-actor.Item.other'),
			} as never);
			await harness.rule.onItemActivated({
				sourceItem: weapon,
				sourceActor: harness.actor,
				card: null,
			} as never);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does nothing when its own item is used', async () => {
			const harness = makeRule({ trigger: 'onCritThrough' });
			await activate(harness);
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('onRangedWeaponAttack', () => {
		const bow = {
			uuid: 'Actor.hero-actor.Item.bow',
			type: 'object',
			system: { objectType: 'weapon' },
		};
		const attackCard = (attackType: string, flags: Record<string, unknown> = {}) => ({
			id: 'attack',
			system: { activation: { targets: { attackType } } },
			flags: { [SYSTEM_ID]: flags },
		});

		it("puts a move of half the hero's speed on the card of a ranged weapon attack", async () => {
			const harness = makeRule({ trigger: 'onRangedWeaponAttack', distance: 'floor(@speed / 2)' });
			const card = attackCard('range');
			offerHosts.length = 0;
			await harness.rule.onItemActivated({
				sourceItem: bow,
				sourceActor: harness.actor,
				card,
			} as never);

			expect(lastOffer().node).toMatchObject({ kind: 'free', distance: 'floor(@speed / 2)' });
			expect(lastOffer().recipients).toBe('self');
			expect(offerHosts.at(-1)).toEqual({ card });
		});

		it('puts the move on a feature attack made with a ranged weapon', async () => {
			const harness = makeRule({ trigger: 'onRangedWeaponAttack' });
			const card = attackCard('range', { weaponUuid: bow.uuid });
			await harness.rule.onItemActivated({
				sourceItem: { uuid: 'Actor.hero-actor.Item.volley', type: 'feature', system: {} },
				sourceActor: harness.actor,
				card,
			} as never);

			expect(postMovementOfferCard).toHaveBeenCalledOnce();
			expect(offerHosts.at(-1)).toEqual({ card });
		});

		it('does nothing for a melee attack, a ranged spell, or a ranged feature with no weapon', async () => {
			const harness = makeRule({ trigger: 'onRangedWeaponAttack' });
			const use = (sourceItem: unknown, card: unknown) =>
				harness.rule.onItemActivated({
					sourceItem,
					sourceActor: harness.actor,
					card,
				} as never);
			const sword = { ...bow, uuid: 'Actor.hero-actor.Item.sword' };
			await use(sword, attackCard('reach'));
			await use({ type: 'feature', system: {} }, attackCard('reach', { weaponUuid: sword.uuid }));
			await use({ type: 'spell', system: {} }, attackCard('range'));
			await use({ type: 'feature', system: {} }, attackCard('range'));
			await use(bow, null);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it("does nothing for another creature's ranged attack", async () => {
			const harness = makeRule({ trigger: 'onRangedWeaponAttack' });
			await harness.rule.onItemActivated({
				sourceItem: bow,
				sourceActor: { id: 'other-actor' },
				card: attackCard('range'),
			} as never);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('Unparalleled Survivalist pack item', () => {
		const path = resolve(
			__dirname,
			'../../../../packs/classFeatures/core/hunter/hunter-subclasses/keeper-of-the-wildheart/unparalleled-survivalist.json',
		);
		const packRule = () => {
			const source = JSON.parse(readFileSync(path, 'utf8'));
			return source.system.rules.find((rule: { type: string }) => rule.type === 'freeMove');
		};
		const card = (attackType: string) => ({
			id: 'attack',
			system: { activation: { targets: { attackType } } },
			flags: {},
		});
		const weapon = { type: 'object', system: { objectType: 'weapon' } };

		it('lets the hero move half their speed, rounded down, before a ranged weapon attack', async () => {
			const harness = makeRule(packRule());
			const ranged = card('range');
			await harness.rule.onItemActivated({
				sourceItem: weapon,
				sourceActor: harness.actor,
				card: ranged,
			} as never);

			expect(lastOffer().node).toMatchObject({
				kind: 'free',
				distance: 'floor(@speed / 2)',
				ignoreDifficultTerrain: false,
			});
			expect(lastOffer().recipients).toBe('self');
			expect(lastOffer().whisper).toBe(false);
			expect(offerHosts.at(-1)).toEqual({ card: ranged });
		});

		it('gives no move on a melee attack', async () => {
			const harness = makeRule(packRule());
			await harness.rule.onItemActivated({
				sourceItem: weapon,
				sourceActor: harness.actor,
				card: card('reach'),
			} as never);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('has no em-dash or middle dot in its text', () => {
			expect(readFileSync(path, 'utf8')).not.toMatch(/[\u2014\u00b7]/);
		});
	});

	describe('onInitiativeRolled', () => {
		it("fires for this actor's roll, from the combatant's token", async () => {
			const harness = makeRule({ trigger: 'onInitiativeRolled' });
			const combatToken = harness.addToken('hero-combat', { actor: harness.actor });
			await harness.rule.onInitiativeRolled({
				actor: harness.actor,
				combatant: { token: combatToken },
			} as never);
			expect(lastOffer().token).toBe(combatToken);
			expect(lastOffer().reason).toContain('Initiative');
		});

		it("does not fire for another actor's roll", async () => {
			const harness = makeRule({ trigger: 'onInitiativeRolled' });
			await harness.rule.onInitiativeRolled({ actor: {}, combatant: {} } as never);
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('the events of a Form', () => {
		const moment = { key: 'once:end', heading: { key: 'x' } };

		it('offers the move on its event, on the card of that event, also after the Form is gone', async () => {
			const harness = makeRule(
				{ trigger: 'onReturnToNormal' },
				{ predicate: (domain) => domain.has('self:transformed') },
			);

			await harness.rule.onActorTransformEvent({
				actor: harness.actor,
				events: ['onReturnToNormal', 'onEndTransformation'],
				host: { moment },
			} as never);

			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(offerHosts.at(-1)).toEqual({ moment });
			expect(lastOffer().token).toBe(harness.heroToken);
		});

		it("does nothing for another event, or another creature's", async () => {
			const harness = makeRule({ trigger: 'onTransform' });

			await harness.rule.onActorTransformEvent({
				actor: harness.actor,
				events: ['onChangeForm'],
				host: { moment },
			} as never);
			await harness.rule.onActorTransformEvent({
				actor: {},
				events: ['onTransform'],
				host: { moment },
			} as never);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('onTurnStart', () => {
		function turnStart(harness: Harness, actor: unknown = harness.actor) {
			return harness.rule.onTurnStart({
				combat: {},
				combatant: { token: harness.heroToken },
				actor,
			} as never);
		}

		it("fires at the start of this actor's own turn", async () => {
			const harness = makeRule({ trigger: 'onTurnStart' });
			await turnStart(harness);
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(lastOffer().reason).toContain('turn');
		});

		it("does not fire at the start of another creature's turn", async () => {
			await turnStart(makeRule({ trigger: 'onTurnStart' }), {});
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('guards the turn start path the same as the others', async () => {
			const config = { trigger: 'onTurnStart' };
			await turnStart(makeRule(config, { isEmbedded: false }));
			await turnStart(makeRule({ ...config, disabled: true }));
			await turnStart(makeRule(config, { predicate: () => false }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('onCritReceived', () => {
		function receive(harness: Harness, isCritical: boolean, targetActor: unknown = harness.actor) {
			return harness.rule.onAttackReceived({
				sourceItem: {},
				sourceActor: {},
				targetActor,
				card: null,
				isCritical,
				isMiss: false,
			} as never);
		}

		it('fires when this actor takes a critical hit', async () => {
			const harness = makeRule({ trigger: 'onCritReceived' });
			await receive(harness, true);
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(lastOffer().token).toBe(harness.heroToken);
		});

		it("offers from this actor's token among the attack card's targets", async () => {
			const harness = makeRule({ trigger: 'onCritReceived' });
			const struck = harness.addToken('hero-struck', { actor: harness.actor });
			const bystander = harness.addToken('bystander');
			const byUuid = new Map([
				[struck.uuid, struck],
				[bystander.uuid, bystander],
			]);
			vi.stubGlobal(
				'fromUuidSync',
				vi.fn((uuid: string) => byUuid.get(uuid) ?? null),
			);
			await harness.rule.onAttackReceived({
				sourceItem: {},
				sourceActor: {},
				targetActor: harness.actor,
				card: { system: { targets: [bystander.uuid, struck.uuid] } },
				isCritical: true,
				isMiss: false,
			} as never);
			expect(lastOffer().token).toBe(struck);
		});

		it('fires for a crit that a reroll discarded when the reroll keeps its crit triggers', async () => {
			const harness = makeRule({ trigger: 'onCritReceived' });
			await harness.rule.onAttackReceived({
				sourceItem: {},
				sourceActor: {},
				targetActor: harness.actor,
				card: null,
				isCritical: false,
				isMiss: false,
				discardedCritTriggers: true,
			} as never);
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
		});

		it('does not fire when an ally crits this actor', async () => {
			const harness = makeRule({ trigger: 'onCritReceived' });
			const ally = { type: 'character', getActiveTokens: () => [] };
			await harness.rule.onAttackReceived({
				sourceItem: {},
				sourceActor: ally,
				targetActor: harness.actor,
				card: null,
				isCritical: true,
				isMiss: false,
			} as never);
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does not fire on a hit that is not critical, or on another target', async () => {
			const harness = makeRule({ trigger: 'onCritReceived' });
			await receive(harness, false);
			await receive(harness, true, {});
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('onPoolGain', () => {
		function gain(harness: Harness, poolIdentifier: string, poolLabel?: string) {
			return harness.rule.onPoolGain({ actor: harness.actor, poolIdentifier, poolLabel } as never);
		}

		it('fires when the named pool gains dice, from the token it finds for the actor', async () => {
			const harness = makeRule({ trigger: 'onPoolGain', poolIdentifier: 'fury' });
			await gain(harness, 'fury', 'Fury Dice');
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(lastOffer().reason).toContain('Fury Dice');
			expect(lastOffer().token).toBe(harness.heroToken);
		});

		it('does not fire for another pool or another trigger', async () => {
			await gain(makeRule({ trigger: 'onPoolGain', poolIdentifier: 'fury' }), 'judgment');
			await gain(makeRule({ trigger: 'onTurnStart', poolIdentifier: 'fury' }), 'fury');
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does not fire without a configured pool, even for an empty pool identifier', async () => {
			await gain(makeRule({ trigger: 'onPoolGain', poolIdentifier: '' }), '');
			await gain(makeRule({ trigger: 'onPoolGain', poolIdentifier: '  ' }), '');
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('guards the pool path the same as the others', async () => {
			const config = { trigger: 'onPoolGain', poolIdentifier: 'fury' };
			await gain(makeRule(config, { isEmbedded: false }), 'fury');
			await gain(makeRule({ ...config, disabled: true }), 'fury');
			await gain(makeRule(config, { predicate: () => false }), 'fury');
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('onChargePoolGain', () => {
		const chargeRule = {
			trigger: 'onChargePoolGain',
			chargePoolGainIdentifier: 'thrill-of-the-hunt',
			distance: 'floor(@speed / 2)',
			ignoresDifficultTerrain: true,
		};

		function gainCharges(harness: Harness, poolIdentifier: string, poolLabel?: string) {
			return harness.rule.onChargePoolGain({
				actor: harness.actor,
				poolIdentifier,
				poolLabel,
			} as never);
		}

		it('offers the rule distance when the named charge pool gains charges', async () => {
			const harness = makeRule(chargeRule);
			await gainCharges(harness, 'thrill-of-the-hunt', 'Thrill of the Hunt');
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(lastOffer().reason).toContain('Thrill of the Hunt');
			expect(lastOffer().node).toEqual({
				kind: 'free',
				distance: 'floor(@speed / 2)',
				direction: 'any',
				ignoreDifficultTerrain: true,
			});
			expect(lastOffer().token).toBe(harness.heroToken);
		});

		describe('distance', () => {
			const RollGlobal = Roll as unknown as {
				replaceFormulaData?: (formula: string, data: Record<string, unknown>) => string;
				safeEval?: (expression: string) => number;
			};
			const original = { replace: RollGlobal.replaceFormulaData, safeEval: RollGlobal.safeEval };

			beforeAll(() => {
				RollGlobal.replaceFormulaData = (formula, data) =>
					formula.replace(/@speed/g, String(data.speed));
				RollGlobal.safeEval = (expression) =>
					Function('floor', `return (${expression});`)(Math.floor) as number;
			});

			afterAll(() => {
				RollGlobal.replaceFormulaData = original.replace;
				RollGlobal.safeEval = original.safeEval;
			});

			it.each([
				[7, 3],
				[6, 3],
				[5, 2],
			])('a creature with speed %i can move %i spaces', async (walk, spaces) => {
				const harness = makeRule(chargeRule);
				harness.actor.system = { attributes: { movement: { walk }, sizeCategory: 'medium' } };
				await gainCharges(harness, 'thrill-of-the-hunt', 'Thrill of the Hunt');
				const { node, actor } = lastOffer();
				const offered = resolveMoveDistance(
					node as Parameters<typeof resolveMoveDistance>[0],
					actor as never,
					harness.actor as never,
				);
				expect(offered).toBe(spaces);
			});
		});

		it('does not fire when a dice pool gains dice', async () => {
			const harness = makeRule(chargeRule);
			await harness.rule.onPoolGain({
				actor: harness.actor,
				poolIdentifier: 'thrill-of-the-hunt',
				poolLabel: 'Thrill of the Hunt',
			} as never);
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does not fire a dice-pool rule when a charge pool gains charges', async () => {
			const harness = makeRule({ trigger: 'onPoolGain', poolIdentifier: 'fury' });
			await gainCharges(harness, 'fury', 'Fury Dice');
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does not fire for another charge pool, or without a configured pool', async () => {
			await gainCharges(makeRule(chargeRule), 'focus');
			await gainCharges(
				makeRule({ trigger: 'onChargePoolGain', chargePoolGainIdentifier: '' }),
				'',
			);
			await gainCharges(
				makeRule({ trigger: 'onChargePoolGain', chargePoolGainIdentifier: '  ' }),
				'',
			);
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('recipients', () => {
		function setUpAllies(harness: Harness) {
			const near = harness.addToken('near');
			harness.addToken('far');
			const hidden = harness.addToken('hidden', { hidden: true });
			const enemy = harness.addToken('enemy', { disposition: HOSTILE });
			const neutral = harness.addToken('neutral', { disposition: NEUTRAL });
			const empty = harness.addToken('empty', { actor: null });
			for (const token of [near, hidden, enemy, neutral, empty])
				distances.set(`hero>${token.id}`, 3);
			distances.set('hero>far', 13);
			return { near };
		}

		it('allies: the same-disposition visible creatures within range', async () => {
			const harness = makeRule({ recipient: 'allies', within: 12 });
			const { near } = setUpAllies(harness);
			await activate(harness);
			expect(lastOffer().recipients).toEqual([near.uuid]);
		});

		it('allies: a creature exactly at the range is included, one space beyond is not', async () => {
			const harness = makeRule({ recipient: 'allies', within: 12 });
			const edge = harness.addToken('edge');
			harness.addToken('beyond');
			distances.set('hero>edge', 12);
			distances.set('hero>beyond', 13);
			await activate(harness);
			expect(lastOffer().recipients).toEqual([edge.uuid]);
		});

		it('allies: a range of 0 means every ally on the scene', async () => {
			const harness = makeRule({ recipient: 'allies', within: 0 });
			const near = harness.addToken('near');
			const far = harness.addToken('far');
			harness.addToken('enemy', { disposition: HOSTILE });
			distances.set('hero>near', 3);
			distances.set('hero>far', 40);
			distances.set('hero>enemy', 3);
			await activate(harness);
			expect(lastOffer().recipients).toEqual([near.uuid, far.uuid]);
		});

		it('selfAndAllies: adds the source token', async () => {
			const harness = makeRule({ recipient: 'selfAndAllies', within: 12 });
			const { near } = setUpAllies(harness);
			await activate(harness);
			expect(lastOffer().recipients).toEqual([harness.heroToken?.uuid, near.uuid]);
		});

		it('allies: a neutral source has no allies, so nothing posts', async () => {
			const harness = makeRule({ recipient: 'allies' });
			if (harness.heroToken) harness.heroToken.disposition = NEUTRAL;
			harness.addToken('other', { disposition: NEUTRAL });
			distances.set('hero>other', 1);
			await activate(harness);
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('charge pool', () => {
		function poolItemOf(harness: Harness) {
			return (harness.actor.items as { contents: { update: ReturnType<typeof vi.fn> }[] })
				.contents[0] as { update: ReturnType<typeof vi.fn> };
		}

		it('an empty identifier is unlimited', async () => {
			const harness = makeRule();
			await activate(harness);
			await activate(harness);
			expect(postMovementOfferCard).toHaveBeenCalledTimes(2);
		});

		it('fires while the pool has a charge and spends one', async () => {
			const harness = makeRule({ chargePoolIdentifier: 'thrill' }, { pool: 1 });
			await activate(harness);
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(poolItemOf(harness).update).toHaveBeenCalledWith(
				{ 'flags.nimble.chargePools': { thrill: expect.objectContaining({ current: 0 }) } },
				expect.anything(),
			);
		});

		it('spends no charge when the card is not posted', async () => {
			postMovementOfferCard.mockResolvedValueOnce(null);
			const harness = makeRule({ chargePoolIdentifier: 'thrill' }, { pool: 1 });
			await activate(harness);
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(poolItemOf(harness).update).not.toHaveBeenCalled();
		});

		it('does not fire on an empty pool', async () => {
			await activate(makeRule({ chargePoolIdentifier: 'thrill' }, { pool: 0 }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does not fire for an actor that is not a character', async () => {
			await activate(makeRule({ chargePoolIdentifier: 'thrill' }, { pool: 2, actorType: 'npc' }));
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('two combatants of one actor rolling Initiative in the same tick share its one charge', async () => {
			const harness = makeRule(
				{ trigger: 'onInitiativeRolled', chargePoolIdentifier: 'thrill' },
				{ pool: 1 },
			);
			const poolItem = poolItemOf(harness) as unknown as {
				update: ReturnType<typeof vi.fn>;
				flags: { nimble: { chargePools: Record<string, { current: number }> } };
			};
			poolItem.update.mockImplementation(async (changes: Record<string, unknown>) => {
				await new Promise((resolve) => setTimeout(resolve, 5));
				const pools = changes['flags.nimble.chargePools'] as Record<string, { current: number }>;
				poolItem.flags.nimble.chargePools.thrill.current = pools.thrill.current;
			});
			const roll = (id: string) =>
				harness.rule.onInitiativeRolled({
					actor: harness.actor,
					combatant: { token: harness.addToken(id, { actor: harness.actor }) },
				} as never);
			await Promise.all([roll('first'), roll('second')]);
			expect(postMovementOfferCard).toHaveBeenCalledTimes(1);
			expect(poolItem.update).toHaveBeenCalledTimes(1);
		});
	});

	describe('onWound', () => {
		function poolItemOf(harness: Harness) {
			return (harness.actor.items as { contents: { update: ReturnType<typeof vi.fn> }[] })
				.contents[0] as { update: ReturnType<typeof vi.fn> };
		}

		it('asks before it posts, and a no spends nothing', async () => {
			const harness = makeRule(
				{ trigger: 'onWound', distance: '12', chargePoolIdentifier: 'thrill' },
				{ pool: 1 },
			);

			await harness.rule.offerOnWound(async () => false);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
			expect(poolItemOf(harness).update).not.toHaveBeenCalled();
		});

		it('posts the move and spends one charge when the player takes it', async () => {
			const harness = makeRule(
				{ trigger: 'onWound', distance: '12', chargePoolIdentifier: 'thrill', whisper: true },
				{ pool: 1 },
			);

			await harness.rule.offerOnWound(async () => true);

			expect(lastOffer().node).toMatchObject({ distance: '12', direction: 'any', kind: 'free' });
			expect(lastOffer().whisper).toBe(true);
			expect(lastOffer().recipients).toBe('self');
			expect(poolItemOf(harness).update).toHaveBeenCalledWith(
				{ 'flags.nimble.chargePools': { thrill: expect.objectContaining({ current: 0 }) } },
				expect.anything(),
			);
		});

		it('does not offer on the Bloodied event, which other rules call a wound', async () => {
			const harness = makeRule({ trigger: 'onWound', distance: '12' });

			await harness.rule.onActorWounded({
				actor: harness.actor,
				previousHp: 10,
				currentHp: 4,
			} as never);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does nothing for another trigger', async () => {
			const harness = makeRule({ trigger: 'onActivation', distance: '12' });

			await harness.rule.offerOnWound(async () => true);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('does nothing when the predicate fails', async () => {
			const harness = makeRule({ trigger: 'onWound', distance: '12' }, { predicate: () => false });

			await harness.rule.offerOnWound(async () => true);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('spends nothing when there is no dialog', async () => {
			const harness = makeRule(
				{ trigger: 'onWound', distance: '12', chargePoolIdentifier: 'thrill' },
				{ pool: 1 },
			);

			await harness.rule.offerOnWound();

			expect(postMovementOfferCard).not.toHaveBeenCalled();
			expect(poolItemOf(harness).update).not.toHaveBeenCalled();
		});

		it('does not fire on an empty pool', async () => {
			const harness = makeRule(
				{ trigger: 'onWound', distance: '12', chargePoolIdentifier: 'thrill' },
				{ pool: 0 },
			);

			await harness.rule.offerOnWound(async () => true);

			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});
	});

	describe('toggles', () => {
		function stubSettings(values: Record<string, boolean>) {
			vi.stubGlobal('game', {
				...(globalThis as unknown as { game: object }).game,
				user: { id: 'gm', isGM: true },
				users: { activeGM: { id: 'gm' } },
				settings: { get: (_scope: string, key: string) => values[key] ?? true },
			});
		}

		it('posts nothing while Movement Offers is off', async () => {
			stubSettings({ 'automation.movementOffers': false });
			await activate(makeRule());
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		it('posts nothing while Movement Tracking is off', async () => {
			stubSettings({ 'automation.movementTracking': false });
			await activate(makeRule());
			expect(postMovementOfferCard).not.toHaveBeenCalled();
		});

		describe('with rule automation off, through the rule event dispatcher', () => {
			type Handler = (...args: unknown[]) => unknown;
			let handlers: Map<string, Handler>;

			beforeAll(async () => {
				const on = Hooks.on as unknown as Mock;
				on.mockClear();
				const { default: register } = await import('../../../hooks/ruleEventDispatch.js');
				register();
				handlers = new Map(on.mock.calls.map(([event, handler]) => [event, handler as Handler]));
			});

			function withRules(harness: Harness): Harness {
				harness.actor.rules = [harness.rule];
				return harness;
			}

			const cases: [string, string, (harness: Harness) => unknown[]][] = [
				['onActivation', systemHookName('useItem'), ({ item }) => [item, null, { targets: [] }]],
				[
					'onInitiativeRolled',
					systemHookName('initiativeRolled'),
					({ actor, heroToken }) => [{ actor, combatant: { token: heroToken } }],
				],
				[
					'onTurnStart',
					'nimbleCombatTurnStart',
					({ actor, heroToken }) => [{ actor, combat: {}, token: heroToken }],
				],
				[
					'onCritReceived',
					systemHookName('damageApplied'),
					({ actor }) => [
						{ sourceActor: {}, targetActor: actor, card: null, isCritical: true, isMiss: false },
					],
				],
				[
					'onPoolGain',
					systemHookName('dicePool.changed'),
					({ actor }) => [{ actor, poolId: 'fury', previousFaces: [], newFaces: [3] }],
				],
				[
					'onChargePoolGain',
					systemHookName('chargePool.changed'),
					({ actor }) => [
						{
							actor,
							poolId: 'actor:thrill-of-the-hunt',
							previousValue: 0,
							newValue: 2,
							poolLabel: 'Thrill of the Hunt',
						},
					],
				],
			];

			it.each(cases)('%s still posts its offer', async (trigger, hook, args) => {
				stubSettings({ 'automation.applyRuleEffects': false });
				const harness = withRules(
					makeRule({
						trigger,
						poolIdentifier: 'fury',
						chargePoolGainIdentifier: 'thrill-of-the-hunt',
					}),
				);
				await handlers.get(hook)?.(...args(harness));
				await vi.waitFor(() => expect(postMovementOfferCard).toHaveBeenCalledTimes(1));
			});

			it('lists every lifecycle method it overrides', () => {
				expect([...FreeMoveRule.alwaysDispatchedEvents].sort()).toEqual(
					[
						'onTurnStart',
						'onAttackReceived',
						'onInitiativeRolled',
						'onItemActivated',
						'onPoolGain',
						'onChargePoolGain',
						'onActorTransformEvent',
					].sort(),
				);
			});
		});
	});

	it('puts the stacks of its effect into the distance, which the mover reads later', async () => {
		const harness = makeRule({ distance: '@stacks * 2' });
		Object.defineProperty(harness.rule, 'stacks', { get: () => 3, configurable: true });
		await activate(harness);
		expect(lastOffer().node.distance).toBe('3 * 2');
	});

	it('several rules on one item each post their own offer', async () => {
		const harness = makeRule();
		const second = makeRule({ distance: '2' });
		Object.defineProperty(second.rule, 'item', { get: () => harness.item, configurable: true });
		await activate(harness);
		await second.rule.onItemActivated({
			sourceItem: harness.item,
			sourceActor: harness.actor,
			card: null,
		} as never);
		expect(postMovementOfferCard).toHaveBeenCalledTimes(2);
		expect(lastOffer().node.distance).toBe('2');
	});
});

describe('FreeMoveRule hosts', () => {
	beforeEach(() => {
		postMovementOfferCard.mockClear();
		offerHosts.length = 0;
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('puts the offer of an item use on its card', async () => {
		const harness = makeRule();
		const card = { id: 'use-card' };
		await harness.rule.onItemActivated({
			sourceItem: harness.item,
			sourceActor: harness.actor,
			card,
		} as never);
		expect(offerHosts.at(-1)).toEqual({ card });
	});

	it('puts the offer of a use with no card on the use that is going on', async () => {
		const { openActivationEvents } = await import('#utils/chat/activationEvents.js');
		const harness = makeRule({ trigger: 'onPoolGain', poolIdentifier: 'fury' });
		const use = openActivationEvents(harness.actor as never);
		await harness.rule.onPoolGain({
			actor: harness.actor,
			poolIdentifier: 'fury',
			poolLabel: 'Fury Dice',
		} as never);
		expect(offerHosts.at(-1)).toEqual({ activation: use });
		use?.close();
	});

	it('has no host for a pool gain outside an item use', async () => {
		const harness = makeRule({ trigger: 'onPoolGain', poolIdentifier: 'fury' });
		await harness.rule.onPoolGain({ actor: harness.actor, poolIdentifier: 'fury' } as never);
		expect(offerHosts.at(-1)).toBeNull();
	});

	it('puts the offer of a crit on the attack card', async () => {
		const harness = makeRule({ trigger: 'onCritReceived' });
		const card = { id: 'attack', system: { targets: [] } };
		await harness.rule.onAttackReceived({
			sourceItem: {},
			sourceActor: {},
			targetActor: harness.actor,
			card,
			isCritical: true,
			isMiss: false,
		} as never);
		expect(offerHosts.at(-1)).toEqual({ card });
	});

	it('puts the offer of a turn start on the card of that turn start', async () => {
		const harness = makeRule({ trigger: 'onTurnStart' });
		await harness.rule.onTurnStart({
			combat: {},
			combatant: {
				id: 'cb',
				name: 'Hero',
				token: harness.heroToken,
				combat: { id: 'c1', round: 2 },
			},
			actor: harness.actor,
			place: { round: 2, turn: 1 },
		} as never);
		expect(offerHosts.at(-1)).toEqual({
			moment: {
				key: 'c1:2:cb:turnStart',
				heading: { key: 'NIMBLE.lastsUntil.chat.heading.turnStart', data: { name: 'Hero' } },
			},
		});
	});

	it('puts the offer of an Initiative roll on its card', async () => {
		const harness = makeRule({ trigger: 'onInitiativeRolled' });
		const card = {
			type: 'initiative',
			system: { combatantId: 'cb' },
			flags: { [SYSTEM_ID]: { initiativeRollId: 'roll-1' } },
		};
		const messages = (globalThis as unknown as { game: { messages: unknown } }).game;
		const saved = messages.messages;
		messages.messages = { contents: [card] };
		try {
			await harness.rule.onInitiativeRolled({
				actor: harness.actor,
				combatant: { id: 'cb', token: harness.heroToken },
				rollId: 'roll-1',
			} as never);
		} finally {
			messages.messages = saved;
		}
		expect(offerHosts.at(-1)).toEqual({ card });
	});
});
