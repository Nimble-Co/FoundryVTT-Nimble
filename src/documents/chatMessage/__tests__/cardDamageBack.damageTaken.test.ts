import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Setup loads these modules before a hoisted mock could apply.
const fireEvent = vi.fn();
const requestSaves = vi.fn(async () => undefined);
vi.resetModules();
vi.doMock('#utils/lastsUntil/lastsUntilEvents.js', async (importOriginal) => ({
	...(await importOriginal<object>()),
	fireEvent,
}));
vi.doMock('#utils/saveRequest/saveRequests.js', async (importOriginal) => ({
	...(await importOriginal<object>()),
	requestSaves,
}));
vi.doMock('#utils/defend/defendRequests.js', () => ({ applyAttackerEffects: vi.fn() }));
vi.doMock('#utils/cost/costLedger.js', () => ({ payCost: vi.fn(async () => true) }));
vi.doMock('#utils/chat/cardOperations.js', async (importOriginal) => ({
	...(await importOriginal<object>()),
	mayActFor: () => true,
	rejectCardRequest: vi.fn(),
}));
const { CardDamageBack } = await import('../cardDamageBack.js');
type StoredRecord = import('../cardDamageBack.js').DamageBackRecord;

const globals = globalThis as unknown as {
	game: { settings?: unknown; user?: unknown };
	[key: string]: unknown;
};

const thorns = {
	id: 'r1',
	type: 'damageBack',
	label: 'Thorns',
	parentDocument: { id: 'eThorns', uuid: 'Actor.mira.ActiveEffect.eThorns', name: 'Thorns' },
	item: { uuid: 'Item.thorns', name: 'Thorns', effects: new Map() },
	amount: 'formula',
	formula: '3',
	rollData: () => ({}),
	damageType: 'piercing',
	ignoreArmor: true,
	notOnAllies: false,
	woundDoubles: true,
	attackerEffectId: '',
	answersAttack: (attack: { trigger?: string }) => attack.trigger === 'attacked',
};

const card = { id: 'attack-card' };

function setup() {
	let records: StoredRecord[] = [];
	const goblin = { uuid: 'Actor.goblin', name: 'Goblin', applyDamage: vi.fn(async () => {}) };
	const host = {
		id: () => 'attack-card',
		card: () => card,
		attacker: () => goblin,
		attackers: () => [{ actor: goblin, token: { disposition: -1 }, delivery: 'melee' }],
		records: () => records,
		update: vi.fn(async (changes: Record<string, unknown>) => {
			records = changes['system.damageBack'] as StoredRecord[];
		}),
	};
	const holder = {
		actor: { uuid: 'Actor.mira', rules: [thorns], getRollData: () => ({}) },
		token: { disposition: 1 },
	};
	globals.fromUuidSync = (uuid: string) =>
		uuid === 'Actor.goblin' ? goblin : uuid === 'Actor.mira' ? { uuid } : null;
	return { back: new CardDamageBack(host as never), holder, goblin, written: () => records };
}

const taken = (goblin: object) => ['takeDamage', goblin, { damageTypes: ['piercing'] }, card];

let automatic = true;
let settings: unknown;
let user: unknown;

beforeEach(() => {
	vi.clearAllMocks();
	automatic = true;
	settings = globals.game.settings;
	user = globals.game.user;
	globals.game.settings = { get: () => automatic };
	globals.game.user = { ...(user ?? {}), isGM: true };
	globals.Roll = class {
		formula: string;
		total = 0;
		constructor(formula: string) {
			this.formula = formula;
		}
		async evaluate() {
			this.total = Number(this.formula);
			return this;
		}
		toJSON() {
			return { formula: this.formula, total: this.total };
		}
	};
});

afterEach(() => {
	globals.game.settings = settings;
	globals.game.user = user;
});

describe('damage back is damage that the attacker takes', () => {
	it('once, when it is dealt at once', async () => {
		const { back, holder, goblin } = setup();

		await back.afterAttack([holder]);

		expect(goblin.applyDamage).toHaveBeenCalledWith(3);
		expect(fireEvent.mock.calls).toEqual([taken(goblin)]);
		expect(requestSaves.mock.calls).toEqual([[card, goblin, 'takeDamage']]);
	});

	it('once, when a click deals a waiting line', async () => {
		automatic = false;
		const { back, holder, goblin, written } = setup();
		await back.afterAttack([holder]);
		expect(fireEvent).not.toHaveBeenCalled();

		await back.resolve(written()[0]?.id ?? '', 'deal', 'gm');

		expect(fireEvent.mock.calls).toEqual([taken(goblin)]);
	});

	it('again, when a Wound doubles it', async () => {
		const { back, holder, goblin, written } = setup();
		await back.afterAttack([holder]);

		await back.resolve(written()[0]?.id ?? '', 'double', 'gm');

		expect(goblin.applyDamage).toHaveBeenCalledTimes(2);
		expect(fireEvent.mock.calls).toEqual([taken(goblin), taken(goblin)]);
	});
});
