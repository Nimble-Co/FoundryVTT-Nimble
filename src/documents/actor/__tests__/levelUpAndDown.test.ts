import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NimbleCharacter } from '../character.js';

interface FakeItem {
	id: string;
	type: string;
	name: string;
	system: Record<string, unknown>;
}

interface HistoryEntry {
	level: number;
	hpIncrease: number;
	abilityIncreases: Record<string, number>;
	skillIncreases: Record<string, number>;
	hitDieAdded: boolean;
	classIdentifier: string;
	grantedFeatureIds: string[];
	grantedSpellIds: string[];
	releasedFeatures: Array<{ uuid: string; level: number }>;
	subclassId?: string | null;
	schoolChoices?: Array<{ ruleId: string; schools: string[] }>;
	hpFollowingMax?: number;
}

function entry(level: number, extra: Partial<HistoryEntry> = {}): HistoryEntry {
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
	};
}

function makeCharacter({
	classLevel,
	history,
	items = [],
	hitDice = { '8': { current: classLevel, origin: Array(classLevel).fill('hunter') } },
	abilityScoreData = {},
}: {
	classLevel: number;
	history: HistoryEntry[];
	items?: FakeItem[];
	hitDice?: Record<string, { current: number; origin: string[] }>;
	abilityScoreData?: Record<string, { value: string }>;
}) {
	const held = new Map(items.map((item) => [item.id, item]));
	const calls: string[] = [];
	const characterClass = {
		id: 'class-1',
		identifier: 'hunter',
		name: 'Hunter',
		system: {
			classLevel,
			hitDieSize: 8,
			hpData: Array(classLevel - 1).fill(5),
			abilityScoreData,
		},
	};
	const itemCollection = {
		get: (id: string) => held.get(id),
		filter: (predicate: (item: FakeItem) => boolean) => [...held.values()].filter(predicate),
		get contents() {
			return [...held.values()];
		},
		[Symbol.iterator]: () => held.values(),
	};
	let created = 0;

	return {
		calls,
		name: 'Hero',
		type: 'character',
		permission: 3,
		system: {
			levelUpHistory: history,
			attributes: { hp: { value: 20, max: 20 }, hitDice },
			skills: { arcana: { points: 1 }, might: { points: 2 } },
			classData: { levels: Array(classLevel).fill('hunter') },
		},
		classes: { hunter: characterClass },
		items: itemCollection,
		sheet: null,
		outputLevelUpSummary: NimbleCharacter.prototype.outputLevelUpSummary,
		createEmbeddedDocuments: vi.fn(
			async (_type: string, sources: Array<Record<string, unknown>>, options?: unknown) => {
				calls.push('create');
				return sources.map((source) => {
					const id =
						(options as { keepId?: boolean } | undefined)?.keepId && source._id
							? (source._id as string)
							: `made-${created++}`;
					const item = {
						id,
						type: source.type as string,
						name: source.name as string,
						system: source.system as Record<string, unknown>,
					};
					held.set(id, item);
					return item;
				});
			},
		),
		deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
			calls.push(`delete:${ids.join(',')}`);
			for (const id of ids) held.delete(id);
		}),
		updateEmbeddedDocuments: vi.fn(async () => {
			calls.push('updateItems');
		}),
		updateItem: vi.fn(async () => {
			calls.push('updateClass');
		}),
		update: vi.fn(async () => {
			calls.push('update');
		}),
	};
}

type Fake = ReturnType<typeof makeCharacter>;

function asCharacter(fake: Fake): NimbleCharacter {
	return fake as unknown as NimbleCharacter;
}

function deletedIds(fake: Fake): string[] {
	return fake.deleteEmbeddedDocuments.mock.calls.flatMap(([, ids]) => ids);
}

function actorUpdate(fake: Fake): Record<string, unknown> {
	const calls = fake.update.mock.calls as unknown as Array<[Record<string, unknown>]>;
	return calls.at(-1)?.[0] ?? {};
}

function subclass(id: string): FakeItem {
	return { id, type: 'subclass', name: id, system: { parentClass: 'hunter' } };
}

function subclassChoice(name: string) {
	return {
		name,
		uuid: `Compendium.nimble.subclasses.Item.${name}`,
		system: { parentClass: 'hunter' },
		toObject: () => ({ name, type: 'subclass', system: { parentClass: 'hunter' }, _stats: {} }),
	};
}

function choices(extra: Record<string, unknown> = {}) {
	return {
		takeAverageHp: true,
		selectedAbilityScore: null,
		skillPointChanges: { arcana: 1 },
		selectedSubclass: null,
		selectedEpicBoon: null,
		spellUuids: [],
		...extra,
	} as never;
}

const g = globalThis as unknown as Record<string, unknown>;
const saved: Record<string, unknown> = {};

beforeEach(() => {
	for (const key of ['Roll', 'ChatMessage', 'fromUuid']) saved[key] = g[key];
	g.Roll = class {
		total = 5;
		async evaluate() {
			return this;
		}
	};
	g.ChatMessage = {
		applyMode: () => undefined,
		create: vi.fn(async (_data: unknown) => ({ id: 'card' })),
	};
});

afterEach(() => {
	for (const [key, value] of Object.entries(saved)) g[key] = value;
});

describe('applyLevelUp', () => {
	it('records the id of the subclass the level made', async () => {
		const fake = makeCharacter({ classLevel: 2, history: [entry(2)] });

		await NimbleCharacter.prototype.applyLevelUp.call(
			asCharacter(fake),
			choices({ selectedSubclass: subclassChoice('Keeper') }),
		);

		const made = fake.items.contents.find((item) => item.type === 'subclass');
		const history = actorUpdate(fake)['system.levelUpHistory'] as HistoryEntry[];
		expect(made).toBeDefined();
		expect(history.at(-1)?.subclassId).toBe(made?.id);
	});

	it('records the school choices and the HP that followed the max', async () => {
		const fake = makeCharacter({ classLevel: 1, history: [] });

		await NimbleCharacter.prototype.applyLevelUp.call(
			asCharacter(fake),
			choices({ schoolChoices: new Map([['rule-a', ['fire', 'ice']]]) }),
		);

		const history = actorUpdate(fake)['system.levelUpHistory'] as HistoryEntry[];
		expect(history.at(-1)).toMatchObject({
			level: 2,
			subclassId: null,
			schoolChoices: [{ ruleId: 'rule-a', schools: ['fire', 'ice'] }],
			hpFollowingMax: 5,
		});
	});

	it('starts a missing Hit Dice entry at 0', async () => {
		const fake = makeCharacter({ classLevel: 1, history: [], hitDice: {} });

		await NimbleCharacter.prototype.applyLevelUp.call(asCharacter(fake), choices());

		expect(actorUpdate(fake)['system.attributes.hitDice.8']).toEqual({
			origin: ['hunter'],
			current: 1,
		});
	});

	it('posts the summary only after the writes', async () => {
		const fake = makeCharacter({ classLevel: 1, history: [] });
		const create = (g.ChatMessage as { create: ReturnType<typeof vi.fn> }).create;
		create.mockImplementation(async () => {
			fake.calls.push('summary');
			return { id: 'card' };
		});

		await NimbleCharacter.prototype.applyLevelUp.call(asCharacter(fake), choices());

		expect(fake.calls.at(-1)).toBe('summary');
		expect(fake.calls).toContain('update');
	});

	it('posts no summary when a write fails', async () => {
		const fake = makeCharacter({ classLevel: 1, history: [] });
		fake.update.mockRejectedValueOnce(new Error('refused'));
		const create = (g.ChatMessage as { create: ReturnType<typeof vi.fn> }).create;

		await expect(
			NimbleCharacter.prototype.applyLevelUp.call(asCharacter(fake), choices()),
		).rejects.toThrow('refused');
		expect(create).not.toHaveBeenCalled();
	});
});

describe('revertLastLevelUp', () => {
	it('deletes only the subclass the level made', async () => {
		const fake = makeCharacter({
			classLevel: 3,
			history: [entry(2), entry(3, { subclassId: 'sub-made' })],
			items: [subclass('sub-made'), subclass('sub-by-hand')],
		});

		await NimbleCharacter.prototype.revertLastLevelUp.call(asCharacter(fake));

		expect(deletedIds(fake)).toContain('sub-made');
		expect(deletedIds(fake)).not.toContain('sub-by-hand');
	});

	it('deletes no subclass when the level made none', async () => {
		const fake = makeCharacter({
			classLevel: 3,
			history: [entry(2), entry(3, { subclassId: null })],
			items: [subclass('sub-by-hand')],
		});

		await NimbleCharacter.prototype.revertLastLevelUp.call(asCharacter(fake));

		expect(deletedIds(fake)).not.toContain('sub-by-hand');
	});

	it('keeps the old rule for an entry from before the record: every subclass at level 3', async () => {
		const fake = makeCharacter({
			classLevel: 3,
			history: [entry(2), entry(3)],
			items: [subclass('sub-a'), subclass('sub-b')],
		});

		await NimbleCharacter.prototype.revertLastLevelUp.call(asCharacter(fake));

		expect(deletedIds(fake)).toEqual(expect.arrayContaining(['sub-a', 'sub-b']));
	});

	it('takes back the HP as HP that follows the max', async () => {
		const fake = makeCharacter({
			classLevel: 2,
			history: [entry(2, { hpIncrease: 5, hpFollowingMax: 5 })],
		});

		await NimbleCharacter.prototype.revertLastLevelUp.call(asCharacter(fake));

		expect(fake.update).toHaveBeenCalledWith(
			expect.objectContaining({ 'system.attributes.hp.value': 15 }),
			expect.objectContaining({ nimble: { hpFollowingMax: -5 } }),
		);
	});

	it('sets the class level from the history entry, not the live class level', async () => {
		const fake = makeCharacter({ classLevel: 5, history: [entry(2), entry(3)] });

		await NimbleCharacter.prototype.revertLastLevelUp.call(asCharacter(fake));

		expect(fake.updateItem).toHaveBeenCalledWith(
			'class-1',
			expect.objectContaining({ 'system.classLevel': 2 }),
		);
	});

	it('clears the ability score the class holds for the level', async () => {
		const fake = makeCharacter({
			classLevel: 4,
			history: [entry(2), entry(3), entry(4)],
			abilityScoreData: { '4': { value: 'strength' } },
		});

		await NimbleCharacter.prototype.revertLastLevelUp.call(asCharacter(fake));

		expect(fake.updateItem).toHaveBeenCalledWith(
			'class-1',
			expect.objectContaining({ 'system.abilityScoreData.4.value': '' }),
		);
	});
});
