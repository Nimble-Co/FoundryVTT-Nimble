import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	monsterArmorActorTransform,
	wolfForm,
} from '../../../../tests/fixtures/actorTransformation.js';
import { AUTOMATION_SETTING_KEYS } from '../../../settings/automationSettings.js';
import {
	UNUSABLE_REASON,
	type UnusableReason,
} from '../../../utils/actorTransformation/unusableReason.js';
import { NimbleBaseActor } from '../base.svelte.js';
import { NimbleCharacter } from '../character.js';

// _populateDerivedTags calls getAdjacencySyncEnabled() which reads
// game.settings.settings.has(...). The default test mock doesn't include
// settings, so we install a minimal stub that reports the setting as missing
// (causing getAdjacencySyncEnabled to early-return false).
beforeAll(() => {
	const gameStub = globalThis as { game?: { settings?: { settings?: Map<string, unknown> } } };
	if (gameStub.game && !gameStub.game.settings) {
		gameStub.game.settings = { settings: new Map() };
	}
});

interface ActorStub {
	statuses: Set<string>;
	effects: object[];
	system: { attributes: { hp: { value: number; max: number }; [key: string]: unknown } };
	tags: Set<string>;
}

function makeStub({
	statuses = [],
	hp = 10,
	hpMax = 10,
}: {
	statuses?: string[];
	hp?: number;
	hpMax?: number;
} = {}): ActorStub {
	return {
		statuses: new Set(statuses),
		effects: [],
		system: { attributes: { hp: { value: hp, max: hpMax } } },
		tags: new Set<string>(),
	};
}

function runPopulate(stub: ActorStub): Set<string> {
	const fn = NimbleBaseActor.prototype._populateDerivedTags;
	fn.call(stub as unknown as InstanceType<typeof NimbleBaseActor>);
	return stub.tags;
}

describe('_populateDerivedTags — a Form', () => {
	const actorTransformFrom = (identifier?: string) => {
		const effect = wolfForm();
		Object.assign(effect.system.form, identifier === undefined ? {} : { identifier });
		return effect;
	};

	it('says that the creature is transformed, and names its form by the identifier of its item', () => {
		const stub = makeStub();
		stub.effects = [actorTransformFrom('fearsome-beast')];

		const tags = runPopulate(stub);

		expect([...tags].filter((tag) => /transformed|form:/.test(tag)).sort()).toEqual([
			'self:form:fearsome-beast',
			'self:transformed',
		]);
	});

	it('a manual Form has no form tag, and the normal form has neither', () => {
		const manual = makeStub();
		manual.effects = [actorTransformFrom()];
		const normal = makeStub();

		expect([...runPopulate(manual)].filter((tag) => /transformed|form:/.test(tag))).toEqual([
			'self:transformed',
		]);
		expect([...runPopulate(normal)].filter((tag) => /transformed|form:/.test(tag))).toEqual([]);
	});
});

describe('_populateDerivedTags — self / target state tags', () => {
	describe('condition tags', () => {
		it('emits a tag for every active status, so rules can gate on holding a condition', () => {
			const tags = runPopulate(makeStub({ statuses: ['swallowed', 'latched'] }));

			expect(tags.has('self:swallowed')).toBe(true);
			expect(tags.has('self:latched')).toBe(true);
		});

		it('emits no condition tag for a status the actor does not have', () => {
			const tags = runPopulate(makeStub({ statuses: ['swallowed'] }));

			expect(tags.has('self:latched')).toBe(false);
		});
	});

	describe('bloodied detection', () => {
		it('adds self:bloodied and target:bloodied when bloodied status is active', () => {
			const tags = runPopulate(makeStub({ statuses: ['bloodied'], hp: 10, hpMax: 10 }));
			expect(tags.has('self:bloodied')).toBe(true);
			expect(tags.has('target:bloodied')).toBe(true);
		});

		it('adds bloodied via HP failsafe when status is missing but HP <= 50%', () => {
			const tags = runPopulate(makeStub({ statuses: [], hp: 5, hpMax: 10 }));
			expect(tags.has('self:bloodied')).toBe(true);
			expect(tags.has('target:bloodied')).toBe(true);
		});

		it('does not add bloodied when HP is above 50% and status is missing', () => {
			const tags = runPopulate(makeStub({ statuses: [], hp: 6, hpMax: 10 }));
			expect(tags.has('self:bloodied')).toBe(false);
			expect(tags.has('target:bloodied')).toBe(false);
		});

		it('does not add bloodied when HP is 0 (failsafe requires hp > 0 so dying actors are excluded)', () => {
			const tags = runPopulate(makeStub({ statuses: [], hp: 0, hpMax: 10 }));
			expect(tags.has('self:bloodied')).toBe(false);
		});
	});

	describe('dying / bloodied mutual exclusion (#579)', () => {
		it('adds self:dying and suppresses bloodied when dying status is active', () => {
			// Both bloodied and dying statuses set — dying takes precedence
			const tags = runPopulate(makeStub({ statuses: ['dying', 'bloodied'], hp: 0, hpMax: 10 }));
			expect(tags.has('self:dying')).toBe(true);
			expect(tags.has('self:bloodied')).toBe(false);
			expect(tags.has('target:bloodied')).toBe(false);
		});

		it('suppresses bloodied via dying even when HP failsafe would otherwise fire', () => {
			// Dying actor with HP at 50% (e.g. wound recovery edge case) — still not bloodied
			const tags = runPopulate(makeStub({ statuses: ['dying'], hp: 5, hpMax: 10 }));
			expect(tags.has('self:dying')).toBe(true);
			expect(tags.has('self:bloodied')).toBe(false);
		});

		it('does not add self:dying when status is missing', () => {
			const tags = runPopulate(makeStub({ statuses: [], hp: 0, hpMax: 10 }));
			expect(tags.has('self:dying')).toBe(false);
		});
	});

	describe('lastStand — coexists with bloodied (intentional)', () => {
		it('adds self:lastStand and self:bloodied when both statuses are active', () => {
			// lastStand monsters are still at low HP; gating on target:bloodied should hit
			const tags = runPopulate(
				makeStub({ statuses: ['lastStand', 'bloodied'], hp: 50, hpMax: 200 }),
			);
			expect(tags.has('self:lastStand')).toBe(true);
			expect(tags.has('self:bloodied')).toBe(true);
			expect(tags.has('target:bloodied')).toBe(true);
		});

		it('adds self:lastStand without bloodied when status is set but HP is full', () => {
			// Unusual but possible during phase-transition setup
			const tags = runPopulate(makeStub({ statuses: ['lastStand'], hp: 200, hpMax: 200 }));
			expect(tags.has('self:lastStand')).toBe(true);
			expect(tags.has('self:bloodied')).toBe(false);
		});
	});

	describe('concentrating', () => {
		it('adds both self: and target: concentrating tags', () => {
			const tags = runPopulate(makeStub({ statuses: ['concentration'], hp: 10, hpMax: 10 }));
			expect(tags.has('self:concentrating')).toBe(true);
			expect(tags.has('target:concentrating')).toBe(true);
		});

		it('does not add concentrating tags when status is missing', () => {
			const tags = runPopulate(makeStub({ statuses: [], hp: 10, hpMax: 10 }));
			expect(tags.has('self:concentrating')).toBe(false);
			expect(tags.has('target:concentrating')).toBe(false);
		});
	});

	describe('fullHp', () => {
		it('adds self:fullHp when HP equals max', () => {
			const tags = runPopulate(makeStub({ hp: 10, hpMax: 10 }));
			expect(tags.has('self:fullHp')).toBe(true);
		});

		it('adds self:fullHp when HP exceeds max', () => {
			const tags = runPopulate(makeStub({ hp: 12, hpMax: 10 }));
			expect(tags.has('self:fullHp')).toBe(true);
		});

		it('does not add self:fullHp below max HP', () => {
			const tags = runPopulate(makeStub({ hp: 9, hpMax: 10 }));
			expect(tags.has('self:fullHp')).toBe(false);
		});

		it('does not add self:fullHp when max HP is 0', () => {
			const tags = runPopulate(makeStub({ hp: 0, hpMax: 0 }));
			expect(tags.has('self:fullHp')).toBe(false);
		});

		it('adds self:fullHp even when statuses is undefined', () => {
			const stub = makeStub({ hp: 10, hpMax: 10 });
			(stub as { statuses?: Set<string> }).statuses = undefined;
			const tags = runPopulate(stub);
			expect(tags.has('self:fullHp')).toBe(true);
		});
	});

	describe('adjacency tags', () => {
		interface AdjacencyFlag {
			enemiesAdjacentCount?: number;
			hasMostAdjacentEnemies?: boolean;
			alliesAdjacentCount?: number;
			hasMostAdjacentAllies?: boolean;
		}

		function makeAdjacencyStub(flag?: AdjacencyFlag): ActorStub {
			const stub = makeStub();
			(
				stub as ActorStub & { getFlag(scope: string, key: string): AdjacencyFlag | undefined }
			).getFlag = (scope, key) => (scope === SYSTEM_ID && key === 'adjacency' ? flag : undefined);
			return stub;
		}

		describe('with adjacency sync enabled', () => {
			let originalSettings: unknown;

			beforeEach(() => {
				const g = globalThis as object as { game: { settings?: unknown } };
				originalSettings = g.game.settings;
				g.game.settings = {
					settings: new Map([[`${SYSTEM_ID}.autoTrackTokenAdjacency`, {}]]),
					get: () => true,
				};
			});

			afterEach(() => {
				(globalThis as object as { game: { settings?: unknown } }).game.settings = originalSettings;
			});

			it('adds enemiesAdjacent:<count> and alliesAdjacent:<count> when counts are positive', () => {
				const tags = runPopulate(
					makeAdjacencyStub({ enemiesAdjacentCount: 2, alliesAdjacentCount: 3 }),
				);
				expect(tags.has('enemiesAdjacent:2')).toBe(true);
				expect(tags.has('alliesAdjacent:3')).toBe(true);
			});

			it('omits alliesAdjacent tags when the count is 0', () => {
				const tags = runPopulate(
					makeAdjacencyStub({ alliesAdjacentCount: 0, hasMostAdjacentAllies: false }),
				);
				expect([...tags].some((t) => t.startsWith('alliesAdjacent:'))).toBe(false);
			});

			it('omits adjacency tags when the flag is absent', () => {
				const tags = runPopulate(makeAdjacencyStub(undefined));
				expect([...tags].some((t) => t.startsWith('enemiesAdjacent:'))).toBe(false);
				expect([...tags].some((t) => t.startsWith('alliesAdjacent:'))).toBe(false);
			});

			it('adds alliesAdjacent:most when hasMostAdjacentAllies is set', () => {
				const tags = runPopulate(
					makeAdjacencyStub({ alliesAdjacentCount: 2, hasMostAdjacentAllies: true }),
				);
				expect(tags.has('alliesAdjacent:2')).toBe(true);
				expect(tags.has('alliesAdjacent:most')).toBe(true);
			});

			it('does not add alliesAdjacent:most when hasMostAdjacentAllies is false', () => {
				const tags = runPopulate(
					makeAdjacencyStub({ alliesAdjacentCount: 1, hasMostAdjacentAllies: false }),
				);
				expect(tags.has('alliesAdjacent:1')).toBe(true);
				expect(tags.has('alliesAdjacent:most')).toBe(false);
			});

			it('adds enemiesAdjacent:most alongside alliesAdjacent:most', () => {
				const tags = runPopulate(
					makeAdjacencyStub({
						enemiesAdjacentCount: 1,
						hasMostAdjacentEnemies: true,
						alliesAdjacentCount: 1,
						hasMostAdjacentAllies: true,
					}),
				);
				expect(tags.has('enemiesAdjacent:most')).toBe(true);
				expect(tags.has('alliesAdjacent:most')).toBe(true);
			});
		});

		describe('with adjacency sync disabled', () => {
			it('omits adjacency tags even when flag data is present', () => {
				// The file-level beforeAll installs a settings stub without the
				// autoTrackTokenAdjacency key, so getAdjacencySyncEnabled() is false.
				const tags = runPopulate(
					makeAdjacencyStub({
						enemiesAdjacentCount: 2,
						hasMostAdjacentEnemies: true,
						alliesAdjacentCount: 2,
						hasMostAdjacentAllies: true,
					}),
				);
				expect([...tags].some((t) => t.startsWith('enemiesAdjacent:'))).toBe(false);
				expect([...tags].some((t) => t.startsWith('alliesAdjacent:'))).toBe(false);
			});
		});
	});

	describe('spacesMovedThisTurn', () => {
		const baseGame = game;
		let tracking: boolean;

		/** A linked combatant token that walked through the given cells this turn. */
		function tokenThatWalked(cells: number[]) {
			return {
				actorLink: true,
				parent: { id: 's1', grid: { distance: 1, measurePath: () => ({}) } },
				movementHistory: cells.map((x) => ({ x, y: 0, action: 'walk' })),
				measureMovementPath: (waypoints: { x: number }[]) => ({
					segments: waypoints.slice(1).map((to, index) => ({
						distance: Math.abs(to.x - waypoints[index].x),
					})),
				}),
			};
		}

		function withCombat(cells: number[], started = true) {
			vi.stubGlobal('game', {
				...game,
				combats: [
					{
						started,
						combatants: [
							{ actorId: 'a1', tokenId: 't1', sceneId: 's1', token: tokenThatWalked(cells) },
						],
					},
				],
			});
		}

		const combatantActor = (): ActorStub => Object.assign(makeStub(), { id: 'a1' });

		const movedTags = (tags: Set<string>) =>
			[...tags].filter((tag) => tag.startsWith('spacesMovedThisTurn:'));

		beforeEach(() => {
			tracking = true;
			vi.stubGlobal('game', {
				...baseGame,
				settings: {
					settings: new Map(),
					get: (_namespace: string, key: string) =>
						key === AUTOMATION_SETTING_KEYS.movementTracking ? tracking : undefined,
				},
			});
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		it('adds the spaces a combatant in a started combat moved this turn', () => {
			withCombat([0, 2, 3]);
			expect(movedTags(runPopulate(combatantActor()))).toEqual(['spacesMovedThisTurn:3']);
		});

		it('adds 0 for a combatant that has not moved this turn', () => {
			withCombat([]);
			expect(movedTags(runPopulate(combatantActor()))).toEqual(['spacesMovedThisTurn:0']);
		});

		it('omits the tag for an actor with no combatant in a started combat', () => {
			withCombat([0, 2], false);
			expect(movedTags(runPopulate(combatantActor()))).toEqual([]);
		});

		it('omits the tag while Movement Tracking is off', () => {
			tracking = false;
			withCombat([0, 2]);
			expect(movedTags(runPopulate(combatantActor()))).toEqual([]);
		});
	});

	describe('condition tags', () => {
		it('adds self: and target: tags for every condition on the creature', () => {
			const tags = runPopulate(makeStub({ statuses: ['distracted', 'prone'] }));
			expect(tags.has('self:distracted')).toBe(true);
			expect(tags.has('target:distracted')).toBe(true);
			expect(tags.has('self:prone')).toBe(true);
			expect(tags.has('target:prone')).toBe(true);
		});

		it('adds the tags of the condition an alias stands for', () => {
			const tags = runPopulate(makeStub({ statuses: ['stunned'] }));
			expect(tags.has('target:stunned')).toBe(true);
			expect(tags.has('target:incapacitated')).toBe(true);
			expect(tags.has('self:incapacitated')).toBe(true);
		});

		it('reads "counts as" one way: Incapacitated alone gives no Stunned, Paralyzed or Unconscious tag', () => {
			const tags = runPopulate(makeStub({ statuses: ['incapacitated'] }));
			expect(tags.has('target:incapacitated')).toBe(true);
			expect(tags.has('target:stunned')).toBe(false);
			expect(tags.has('target:paralyzed')).toBe(false);
			expect(tags.has('self:unconscious')).toBe(false);
		});

		it('gives Stunned the Incapacitated tag and no Restrained tag', () => {
			const tags = runPopulate(makeStub({ statuses: ['stunned'] }));
			expect(tags.has('target:incapacitated')).toBe(true);
			expect(tags.has('target:restrained')).toBe(false);
			expect(tags.has('self:restrained')).toBe(false);
		});

		it('keeps Grappled and Restrained counting as each other', () => {
			expect(runPopulate(makeStub({ statuses: ['grappled'] })).has('target:restrained')).toBe(true);
			expect(runPopulate(makeStub({ statuses: ['restrained'] })).has('target:grappled')).toBe(true);
		});

		it('adds tags for a condition the GM added', () => {
			const conditions = CONFIG.NIMBLE.conditions as Record<string, string>;
			conditions.soaked = 'Soaked';
			try {
				const tags = runPopulate(makeStub({ statuses: ['soaked'] }));
				expect(tags.has('target:soaked')).toBe(true);
			} finally {
				delete conditions.soaked;
			}
		});

		it('adds no tags for a status that is not a condition', () => {
			const tags = runPopulate(makeStub({ statuses: ['someModuleStatus'] }));
			expect(tags.has('self:someModuleStatus')).toBe(false);
			expect(tags.has('target:someModuleStatus')).toBe(false);
		});

		it('keeps bloodied off a dying creature', () => {
			const tags = runPopulate(makeStub({ statuses: ['dying', 'bloodied'], hp: 0 }));
			expect(tags.has('target:bloodied')).toBe(false);
			expect(tags.has('target:dying')).toBe(true);
		});

		it('keeps the concentrating tags and adds no concentration tags', () => {
			const tags = runPopulate(makeStub({ statuses: ['concentration'] }));
			expect(tags.has('target:concentrating')).toBe(true);
			expect(tags.has('target:concentration')).toBe(false);
		});
	});

	describe('size and armor tags', () => {
		function withAttributes(attributes: Record<string, unknown>): ActorStub {
			const stub = makeStub();
			Object.assign(stub.system.attributes, attributes);
			return stub;
		}

		it('adds self: and target: size tags', () => {
			const tags = runPopulate(withAttributes({ sizeCategory: 'small' }));
			expect(tags.has('self:size:small')).toBe(true);
			expect(tags.has('target:size:small')).toBe(true);
		});

		it("adds a monster's armor, and none for no armor", () => {
			const medium = runPopulate(withAttributes({ armor: 'medium' }));
			expect(medium.has('self:armor:medium')).toBe(true);
			expect(medium.has('target:armor:medium')).toBe(true);
			expect(runPopulate(withAttributes({ armor: 'none' })).has('target:armor:none')).toBe(true);
			expect(runPopulate(withAttributes({ armor: 'odd' })).has('target:armor:none')).toBe(true);
		});

		it('adds the monster armor that a Form gives a hero, and none when the Form keeps its armor', () => {
			const hero = withAttributes({ armor: { value: 2, components: [] } });
			hero.effects = [monsterArmorActorTransform('medium')];
			expect(runPopulate(hero).has('self:armor:medium')).toBe(true);
			const kept = withAttributes({ armor: { value: 5, components: [] } });
			kept.effects = [monsterArmorActorTransform('medium', { kept: true })];
			expect([...runPopulate(kept)].some((tag) => tag.includes('armor:medium'))).toBe(false);
		});

		it('adds no armor tag for a creature with no armor field', () => {
			const tags = runPopulate(makeStub());
			expect([...tags].some((tag) => tag.includes('armor:'))).toBe(false);
		});
	});

	describe('character subclass tags', () => {
		interface ItemStub {
			isType(type: string): boolean;
			identifier: string;
		}

		function runCharacterPopulate(
			items: ItemStub[],
			effects: object[] = [],
			origins: { ancestry?: object; background?: object } = {},
		): Set<string> {
			const stub = {
				...makeStub(),
				effects,
				levels: { character: 3, classes: {} },
				classes: {},
				ancestry: undefined,
				background: undefined,
				...origins,
				items,
			};

			const fn = NimbleCharacter.prototype._populateDerivedTags;
			fn.call(stub as unknown as InstanceType<typeof NimbleCharacter>);
			return stub.tags;
		}

		function makeItemStub(type: string, identifier: string): ItemStub {
			return { isType: (t: string) => t === type, identifier };
		}

		function armorItem(ruleDisabled: boolean) {
			return {
				isType: (t: string) => t === 'object',
				identifier: 'half-plate',
				system: { objectType: 'armor' },
				rules: new Map([['ac', { type: 'armorClass', disabled: ruleDisabled }]]),
			};
		}

		it('gives an unarmored hero armor:none, and a hero who wears armor no armor:none', () => {
			expect(runCharacterPopulate([]).has('target:armor:none')).toBe(true);
			const worn = runCharacterPopulate([armorItem(false) as unknown as ItemStub]);
			expect(worn.has('target:armor:none')).toBe(false);
			expect(worn.has('self:armor:none')).toBe(false);
		});

		it('gives a hero in the monster armor of a Form that armor, not armor:none', () => {
			const tags = runCharacterPopulate([], [monsterArmorActorTransform('heavy')]);
			expect(tags.has('target:armor:heavy')).toBe(true);
			expect(tags.has('target:armor:none')).toBe(false);
		});

		it('counts armor that is not worn as no armor', () => {
			const stowed = runCharacterPopulate([armorItem(true) as unknown as ItemStub]);
			expect(stowed.has('self:armor:none')).toBe(true);
			expect(stowed.has('target:armor:none')).toBe(true);
		});

		function shieldItem(equipped: boolean) {
			return {
				isType: (t: string) => t === 'object',
				identifier: 'iron-shield',
				system: { objectType: 'shield', equipped },
				rules: new Map(),
			};
		}

		it('gives self:shield only for an equipped shield', () => {
			const held = runCharacterPopulate([shieldItem(true) as unknown as ItemStub]);
			expect(held.has('self:shield')).toBe(true);
			expect(held.has('self:noShield')).toBe(false);
			const stowed = runCharacterPopulate([shieldItem(false) as unknown as ItemStub]);
			expect(stowed.has('self:shield')).toBe(false);
			expect(stowed.has('self:noShield')).toBe(true);
		});

		describe('in a Form that makes items Unusable', () => {
			type Unusable = { unusable: UnusableReason | null };
			const chainmail = (unusable: UnusableReason | null = UNUSABLE_REASON) =>
				({ ...armorItem(false), type: 'object', unusable }) as unknown as ItemStub;
			const shield = (unusable: UnusableReason | null = UNUSABLE_REASON) =>
				({ ...shieldItem(true), type: 'object', unusable }) as unknown as ItemStub;

			it('does not count Unusable armor or an Unusable shield', () => {
				const tags = runCharacterPopulate(
					[chainmail(), shield()],
					[monsterArmorActorTransform('medium')],
				);

				expect(tags.has('armor:unarmored')).toBe(true);
				expect(tags.has('self:noShield')).toBe(true);
			});

			it('counts them while the Form keeps the armor number, and when they are kept', () => {
				const keptNumber = runCharacterPopulate(
					[chainmail(), shield()],
					[monsterArmorActorTransform('medium', { kept: true })],
				);
				const keptGroup = runCharacterPopulate(
					[chainmail(null), shield(null)],
					[monsterArmorActorTransform('medium')],
				);

				for (const tags of [keptNumber, keptGroup]) {
					expect(tags.has('armor:equipped')).toBe(true);
					expect(tags.has('self:shield')).toBe(true);
				}
			});

			it('gives no feature tag for an Unusable feature', () => {
				const lithe: ItemStub & Unusable = {
					...makeItemStub('feature', 'lithe'),
					unusable: UNUSABLE_REASON,
				};
				const rage: ItemStub & Unusable = { ...makeItemStub('feature', 'rage'), unusable: null };

				const tags = runCharacterPopulate([lithe, rage]);

				expect(tags.has('feature:lithe')).toBe(false);
				expect(tags.has('feature:rage')).toBe(true);
			});

			it('gives no ancestry or background tag while they are Unusable', () => {
				const origins = (unusable: UnusableReason | null) => ({
					ancestry: { type: 'ancestry', identifier: 'elf', system: {}, unusable },
					background: { type: 'background', identifier: 'sage', system: {}, unusable },
				});

				const unusable = runCharacterPopulate([], [], origins(UNUSABLE_REASON));
				const kept = runCharacterPopulate([], [], origins(null));

				expect([unusable.has('ancestry:elf'), unusable.has('background:sage')]).toEqual([
					false,
					false,
				]);
				expect([kept.has('ancestry:elf'), kept.has('background:sage')]).toEqual([true, true]);
			});
		});

		it('adds subclass:<identifier> for each subclass item', () => {
			const tags = runCharacterPopulate([
				makeItemStub('subclass', 'path-of-the-mountainheart'),
				makeItemStub('subclass', 'circle-of-sky-and-storm'),
			]);
			expect(tags.has('subclass:path-of-the-mountainheart')).toBe(true);
			expect(tags.has('subclass:circle-of-sky-and-storm')).toBe(true);
		});

		it('adds feature:<identifier> for each feature item', () => {
			const tags = runCharacterPopulate([
				makeItemStub('feature', 'supreme-execution'),
				makeItemStub('subclass', 'tools-of-the-trade'),
			]);
			expect(tags.has('feature:supreme-execution')).toBe(true);
			expect(tags.has('feature:tools-of-the-trade')).toBe(false);
		});

		it('does not add subclass tags for items of other types', () => {
			const tags = runCharacterPopulate([makeItemStub('feature', 'some-feature')]);
			expect([...tags].some((t) => t.startsWith('subclass:'))).toBe(false);
		});
	});

	describe('combined states', () => {
		it('a bloodied + concentrating actor gets all four tags', () => {
			const tags = runPopulate(
				makeStub({ statuses: ['bloodied', 'concentration'], hp: 5, hpMax: 10 }),
			);
			expect(tags.has('self:bloodied')).toBe(true);
			expect(tags.has('target:bloodied')).toBe(true);
			expect(tags.has('self:concentrating')).toBe(true);
			expect(tags.has('target:concentrating')).toBe(true);
		});

		it('a dying + concentrating actor keeps dying and concentrating but not bloodied', () => {
			// Dying suppresses bloodied; concentration is independent
			const tags = runPopulate(
				makeStub({ statuses: ['dying', 'bloodied', 'concentration'], hp: 0, hpMax: 10 }),
			);
			expect(tags.has('self:dying')).toBe(true);
			expect(tags.has('self:bloodied')).toBe(false);
			expect(tags.has('self:concentrating')).toBe(true);
			expect(tags.has('target:concentrating')).toBe(true);
		});
	});
});

describe('the size tag', () => {
	const core = Object.getPrototypeOf(NimbleBaseActor.prototype) as {
		prepareEmbeddedDocuments?: () => void;
	};
	const original = core.prepareEmbeddedDocuments;

	afterEach(() => {
		core.prepareEmbeddedDocuments = original;
	});

	it('has the size that an effect gives in its initial phase', () => {
		core.prepareEmbeddedDocuments = function (this: unknown) {
			(this as ActorStub).system.attributes.sizeCategory = 'tiny';
		};
		const stub = Object.assign(makeStub(), {
			prototypeToken: { disposition: 1 },
			_preparePropagatedItemData: () => {},
		});
		stub.system.attributes.sizeCategory = 'medium';
		const actor = Object.assign(Object.create(NimbleBaseActor.prototype), stub) as NimbleBaseActor;

		actor._populateBaseTags();
		actor.prepareEmbeddedDocuments();

		expect([...stub.tags].filter((tag) => tag.startsWith('size:'))).toEqual(['size:tiny']);
	});
});
