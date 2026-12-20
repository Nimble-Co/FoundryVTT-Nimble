import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';

import { hpGained } from '../actorHpChangePaths.js';

import {
	applyLevel,
	type LevelChoices,
	type LevelStepActor,
	type LevelStepClass,
	type LevelStepPlan,
	type LevelStepSource,
	type LevelUpHistoryEntry,
	resetToLevelOne,
	subclassIdsUndone,
	undoLevel,
} from '../levelStep.js';

interface PlainItem {
	id: string;
	type: string;
	name: string;
	system: { rules?: unknown[]; [key: string]: unknown };
}

interface PlainCharacter {
	actor: Omit<LevelStepActor, 'items'> & { items: PlainItem[] };
	characterClass: LevelStepClass;
}

const schoolRule = (chosenSchools: string[]) => ({
	type: 'grantSpells',
	id: 'rule-a',
	mode: 'selectSchool',
	schools: ['fire', 'ice'],
	predicate: { level: { min: 2 } },
	chosenSchools,
});

function oldEntry(level: number, extra: Partial<LevelUpHistoryEntry> = {}) {
	return {
		level,
		hpIncrease: 5,
		abilityIncreases: {},
		skillIncreases: {},
		hitDieAdded: true,
		classIdentifier: 'hunter',
		grantedFeatureIds: [],
		grantedSpellIds: [],
		releasedFeatures: [],
		...extra,
	} as unknown as LevelUpHistoryEntry;
}

function hero(
	classLevel = 1,
	history: LevelUpHistoryEntry[] = [],
	items: PlainItem[] = [],
): PlainCharacter {
	return {
		actor: {
			system: {
				attributes: {
					hp: { value: 12 },
					hitDice: { '8': { current: classLevel, origin: Array(classLevel).fill('hunter') } },
				},
				classData: { levels: Array(classLevel).fill('hunter') },
				skills: { arcana: { points: 1 }, might: { points: 2 } },
				levelUpHistory: history,
			},
			items: [
				{ id: 'class-1', type: 'class', name: 'Hunter', system: {} },
				{ id: 'feat-own', type: 'feature', name: 'Own', system: { rules: [schoolRule([])] } },
				...items,
			],
		},
		characterClass: {
			id: 'class-1',
			identifier: 'hunter',
			system: {
				classLevel,
				hitDieSize: 8,
				hpData: Array(classLevel - 1).fill(5),
				abilityScoreData: { '4': { value: '' } },
			},
		},
	};
}

function ids() {
	let next = 0;
	return () => `id-${next++}`;
}

function source(name: string, type = 'feature'): LevelStepSource {
	return { name, type, system: {}, _stats: { compendiumSource: `uuid-${name}` } };
}

function choices(extra: Partial<LevelChoices> = {}): LevelChoices {
	return {
		hpGain: 6,
		abilityScore: null,
		skillPointChanges: { arcana: 1, might: 0 },
		subclass: null,
		featureSources: [],
		spellSources: [],
		schoolChoices: new Map(),
		releasedFeatures: [],
		...extra,
	};
}

function setPath(target: Record<string, unknown>, path: string, value: unknown) {
	const keys = path.split('.');
	let cursor = target;
	for (const key of keys.slice(0, -1)) {
		cursor[key] ??= {};
		cursor = cursor[key] as Record<string, unknown>;
	}
	cursor[keys.at(-1) as string] = structuredClone(value);
}

/** Writes a plan to plain data the way the document writes it. */
function write(character: PlainCharacter, plan: LevelStepPlan): PlainCharacter {
	const next = structuredClone(character);
	for (const created of plan.createItems) {
		next.actor.items.push({
			id: created._id as string,
			type: created.type as string,
			name: created.name as string,
			system: created.system as PlainItem['system'],
		});
	}
	next.actor.items = next.actor.items.filter((item) => !plan.deleteItemIds.includes(item.id));
	for (const update of plan.itemUpdates) {
		const item = next.actor.items.find((candidate) => candidate.id === update._id);
		if (item) item.system.rules = structuredClone(update['system.rules']);
	}
	for (const [path, value] of Object.entries(plan.classUpdate)) {
		setPath(next.characterClass as unknown as Record<string, unknown>, path, value);
	}
	for (const [path, value] of Object.entries(plan.actorUpdate)) {
		setPath(next.actor as unknown as Record<string, unknown>, path, value);
	}
	return next;
}

function levelUp(character: PlainCharacter, picks: Partial<LevelChoices> = {}) {
	const plan = applyLevel(character.actor, character.characterClass, choices(picks), ids());
	return { plan, after: write(character, plan) };
}

function levelDown(character: PlainCharacter, restored = new Map<string, LevelStepSource>()) {
	const plan = undoLevel(character.actor, character.characterClass, restored, ids());
	if (!plan) throw new Error('nothing to undo');
	return { plan, after: write(character, plan) };
}

describe('applyLevel', () => {
	it('raises the level, the HP, the Hit Dice and the skills', () => {
		const { after, plan } = levelUp(hero(1));

		expect(after.characterClass.system).toMatchObject({ classLevel: 2, hpData: [6] });
		expect(after.actor.system.attributes.hp.value).toBe(18);
		expect(after.actor.system.attributes.hitDice['8']).toEqual({
			current: 2,
			origin: ['hunter', 'hunter'],
		});
		expect(after.actor.system.skills).toEqual({ arcana: { points: 2 }, might: { points: 2 } });
		expect(after.actor.system.classData.levels).toEqual(['hunter', 'hunter']);
		expect(plan.hpFollowingMax).toBe(6);
	});

	it('starts a missing Hit Dice entry at 0', () => {
		const character = hero(1);
		character.actor.system.attributes.hitDice = {};

		expect(levelUp(character).after.actor.system.attributes.hitDice['8']).toEqual({
			current: 1,
			origin: ['hunter'],
		});
	});

	it('names the items it makes in the history entry before they exist', () => {
		const { plan } = levelUp(hero(2, [oldEntry(2)]), {
			subclass: { name: 'Keeper', parentClass: 'hunter', source: source('Keeper', 'subclass') },
			featureSources: [source('Boon'), source('Feature')],
			spellSources: [source('Spark', 'spell')],
		});

		expect(plan.createItems.map((item) => [item.name, item._id])).toEqual([
			['Keeper', 'id-0'],
			['Boon', 'id-1'],
			['Feature', 'id-2'],
			['Spark', 'id-3'],
		]);
		expect(plan.historyEntry).toMatchObject({
			level: 3,
			subclassId: 'id-0',
			grantedFeatureIds: ['id-1', 'id-2'],
			grantedSpellIds: ['id-3'],
			hpFollowingMax: 6,
		});
	});

	it('refuses a subclass of another class and records none', () => {
		const { plan } = levelUp(hero(2, [oldEntry(2)]), {
			subclass: { name: 'Thorn', parentClass: 'mage', source: source('Thorn', 'subclass') },
		});

		expect(plan.refusedSubclass).toBe('Thorn');
		expect(plan.createItems).toEqual([]);
		expect(plan.historyEntry.subclassId).toBeNull();
	});

	it('records the ability score as a count per ability, and sets it on the class', () => {
		const { plan } = levelUp(hero(3, [oldEntry(2), oldEntry(3)]), {
			abilityScore: 'strength',
		});

		expect(plan.historyEntry.abilityIncreases).toEqual({ strength: 1 });
		expect(plan.classUpdate['system.abilityScoreData.4.value']).toBe('strength');
	});

	it('stores and records the school choices', () => {
		const { plan, after } = levelUp(hero(1), {
			schoolChoices: new Map([['rule-a', ['ice']]]),
		});

		expect(plan.historyEntry.schoolChoices).toEqual([{ ruleId: 'rule-a', schools: ['ice'] }]);
		expect(after.actor.items.find((item) => item.id === 'feat-own')?.system.rules).toEqual([
			schoolRule(['ice']),
		]);
	});

	it('drops the released features and takes them off the entry that granted them', () => {
		const character = hero(
			2,
			[oldEntry(2, { grantedFeatureIds: ['old-pick'] })],
			[{ id: 'old-pick', type: 'feature', name: 'Old pick', system: {} }],
		);

		const { plan, after } = levelUp(character, {
			releasedFeatures: [{ id: 'old-pick', uuid: 'uuid-old', level: 2 }],
		});

		expect(plan.deleteItemIds).toEqual(['old-pick']);
		expect(plan.historyEntry.releasedFeatures).toEqual([{ uuid: 'uuid-old', level: 2 }]);
		expect(after.actor.system.levelUpHistory[0].grantedFeatureIds).toEqual([]);
	});

	describe('a spell that a feature names', () => {
		const namedGrant = (...uuids: string[]) => ({
			type: 'grantSpells',
			id: 'grant',
			mode: 'auto',
			uuids,
			schools: [],
			tiers: [0],
		});
		const withRules = (item: LevelStepSource, rules: unknown[]): LevelStepSource => ({
			...item,
			system: { rules },
		});
		const linkOf = (plan: LevelStepPlan, name: string) =>
			(plan.createItems.find((item) => item.name === name) as { flags?: object }).flags;

		it('is a Granted Spell from the new feature, which stays', () => {
			const { plan } = levelUp(hero(14), {
				featureSources: [withRules(source('Enveloped'), [namedGrant('uuid-Dragonform')])],
				spellSources: [source('Dragonform', 'spell')],
			});

			expect(linkOf(plan, 'Dragonform')).toEqual({
				[SYSTEM_ID]: { grantedSpell: { item: 'id-0', rule: 'grant', stays: true } },
			});
		});

		it('links to an owned feature that names it', () => {
			const owned = {
				id: 'feat-reprisal',
				type: 'feature',
				name: 'Reprisal',
				system: { rules: [namedGrant('uuid-Glacier Strike')] },
			};
			const { plan } = levelUp(hero(15, [], [owned]), {
				spellSources: [source('Glacier Strike', 'spell')],
			});

			expect(linkOf(plan, 'Glacier Strike')).toEqual({
				[SYSTEM_ID]: { grantedSpell: { item: 'feat-reprisal', rule: 'grant', stays: true } },
			});
		});

		it('a spell from a school grant has no link', () => {
			const { plan } = levelUp(hero(2), {
				featureSources: [withRules(source('Enveloped'), [namedGrant('uuid-Dragonform')])],
				spellSources: [source('Spark', 'spell')],
			});

			expect(linkOf(plan, 'Spark')).toBeUndefined();
		});

		it('an object that names the spell gives no link', () => {
			const wand = {
				id: 'wand',
				type: 'object',
				name: 'Wand',
				system: { rules: [namedGrant('uuid-Spark')] },
			};
			const { plan } = levelUp(hero(2, [], [wand]), {
				spellSources: [source('Spark', 'spell')],
			});

			expect(linkOf(plan, 'Spark')).toBeUndefined();
		});
	});
});

describe('undoLevel', () => {
	it('gives back the character as it was before the level', () => {
		const before = hero(
			3,
			[oldEntry(2), oldEntry(3)],
			[{ id: 'sub-by-hand', type: 'subclass', name: 'By hand', system: {} }],
		);

		const { after: levelled } = levelUp(before, {
			abilityScore: 'strength',
			subclass: { name: 'Keeper', parentClass: 'hunter', source: source('Keeper', 'subclass') },
			featureSources: [source('Feature')],
			spellSources: [source('Spark', 'spell')],
			schoolChoices: new Map([['rule-a', ['fire']]]),
		});
		const { after } = levelDown(levelled);

		expect(after).toEqual(before);
	});

	it('takes back only the subclass the level made', () => {
		const levelled = levelUp(hero(2, [oldEntry(2)]), {
			subclass: { name: 'Keeper', parentClass: 'hunter', source: source('Keeper', 'subclass') },
		}).after;
		levelled.actor.items.push({ id: 'sub-by-hand', type: 'subclass', name: 'By hand', system: {} });

		const { plan } = levelDown(levelled);

		expect(plan.deleteItemIds).toEqual(['id-0']);
	});

	it('takes back the HP the level added, as HP that follows the max', () => {
		const { plan, after } = levelDown(levelUp(hero(1)).after);

		expect(after.actor.system.attributes.hp.value).toBe(12);
		expect(plan.hpFollowingMax).toBe(-6);
	});

	it('takes HP no lower than 0, and sends only the HP it took as following the max', () => {
		const levelled = levelUp(hero(1)).after;
		levelled.actor.system.attributes.hp.value = 4;

		const { plan, after } = levelDown(levelled);

		expect(after.actor.system.attributes.hp.value).toBe(0);
		expect(
			hpGained(after.actor, {
				nimble: { previousHp: { value: 4 }, hpFollowingMax: plan.hpFollowingMax },
			}),
		).toBe(0);
		expect(plan.hpFollowingMax).toBe(-4);
	});

	it('takes back a Hit Die, but never below 0 when all of them are spent', () => {
		const levelled = levelUp(hero(1)).after;
		levelled.actor.system.attributes.hitDice['8'] = { current: 0, origin: ['hunter', 'hunter'] };

		expect(levelDown(levelled).after.actor.system.attributes.hitDice['8']).toEqual({
			current: 0,
			origin: ['hunter'],
		});
	});

	it('takes the class level from the history entry', () => {
		const character = hero(3, [oldEntry(2), oldEntry(3)]);
		character.characterClass.system.classLevel = 5;

		expect(levelDown(character).plan.classUpdate['system.classLevel']).toBe(2);
	});

	it('clears the ability score the class holds for the level, whatever the entry says', () => {
		const character = hero(4, [oldEntry(2), oldEntry(3), oldEntry(4)]);
		character.characterClass.system.abilityScoreData = { '4': { value: 'dexterity' } };

		expect(levelDown(character).plan.classUpdate['system.abilityScoreData.4.value']).toBe('');
	});

	it('restores the released features onto the level that first granted them', () => {
		const character = hero(3, [
			oldEntry(2, { grantedFeatureIds: [] }),
			oldEntry(3, { releasedFeatures: [{ uuid: 'uuid-old', level: 2 }] }),
		]);

		const { plan, after } = levelDown(character, new Map([['uuid-old', source('Old pick')]]));

		expect(plan.createItems).toEqual([{ ...source('Old pick'), _id: 'id-0' }]);
		expect(after.actor.system.levelUpHistory).toEqual([
			expect.objectContaining({ level: 2, grantedFeatureIds: ['id-0'] }),
		]);
	});

	it('reports skill points that moved away since the level', () => {
		const character = hero(2, [oldEntry(2, { skillIncreases: { might: 3 } })]);

		const { plan, after } = levelDown(character);

		expect(after.actor.system.skills.might).toEqual({ points: 0 });
		expect(plan.skillShortfalls).toEqual([{ skill: 'might', shortfall: 1 }]);
	});

	it('gives nothing to undo with no history', () => {
		const character = hero(1);
		expect(undoLevel(character.actor, character.characterClass, new Map(), ids())).toBeNull();
	});

	describe('an entry from before the records', () => {
		it('takes back every subclass at level 3 or lower, and none above', () => {
			const items = [
				{ id: 'sub-a', type: 'subclass' },
				{ id: 'sub-b', type: 'subclass' },
			];

			expect(subclassIdsUndone(oldEntry(3), items)).toEqual(['sub-a', 'sub-b']);
			expect(subclassIdsUndone(oldEntry(4), items)).toEqual([]);
		});

		it('takes back the HP increase and the school choices asked at the level', () => {
			const character = hero(2, [oldEntry(2)]);
			character.actor.items[1].system.rules = [schoolRule(['fire'])];

			const { plan, after } = levelDown(character);

			expect(plan.hpFollowingMax).toBe(-5);
			expect(after.actor.system.attributes.hp.value).toBe(7);
			expect(after.actor.items[1].system.rules).toEqual([schoolRule([])]);
		});
	});
});

describe('resetToLevelOne', () => {
	it('changes nothing when the history fits the level', () => {
		const character = hero(3, [oldEntry(2), oldEntry(3)]);
		expect(resetToLevelOne(character.actor, character.characterClass)).toBeNull();
	});

	it('puts a character with a short history back to level 1', () => {
		const character = hero(
			3,
			[oldEntry(2)],
			[{ id: 'sub-a', type: 'subclass', name: 'A', system: {} }],
		);

		const plan = resetToLevelOne(character.actor, character.characterClass);

		expect(plan).toMatchObject({
			classUpdate: {
				'system.classLevel': 1,
				'system.hpData': [5],
				'system.abilityScoreData.2.value': '',
				'system.abilityScoreData.3.value': '',
			},
			actorUpdate: { 'system.levelUpHistory': [], 'system.classData.levels': ['hunter'] },
			deleteItemIds: ['sub-a'],
		});
		expect(plan?.hpFollowingMax).toBeUndefined();
	});
});
