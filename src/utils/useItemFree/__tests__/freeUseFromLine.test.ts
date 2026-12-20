import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardEvent, FreeUseAction, LineChoice } from '#types/cardEvent.d.ts';
import type { MovementOffer } from '#types/movement.js';
import { UNUSABLE_REASON, type UnusableReason } from '#utils/actorTransformation/unusableReason.js';
import { cardEventsOf, cardEventText } from '#utils/chat/cardEvents.js';
import {
	actorTransformFromItem,
	setEffects,
} from '../../../../tests/fixtures/actorTransformation.js';
import { type FreeUseOffer, freeUseLine } from '../offerFreeUse.js';

const hasRuleCharge = vi.fn((..._args: unknown[]) => true);

// Setup loads these modules before a hoisted mock could apply.
vi.resetModules();
const gate = await vi.importActual<typeof import('#utils/chargePool/ruleChargeGate.js')>(
	'#utils/chargePool/ruleChargeGate.js',
);
vi.doMock('#utils/chargePool/ruleChargeGate.js', () => ({
	...gate,
	hasRuleCharge,
	rulePoolState: () => ({ key: 'swift', label: 'Swift', current: 0, hidden: false }),
}));
const { freeUseBlockedReason, freeUseFromLine } = await import('../freeUseFromLine.js');
const { closeChoice } = await import('../closeChoice.js');
const { useItemStepDependencies: dependencies } = await import(
	'#utils/useItemStep/pickStepItem.js'
);

type Globals = Record<string, any>;
const globals = globalThis as Globals;

const RAGE = {
	id: 'i-rage',
	uuid: 'Actor.grom.Item.i-rage',
	name: 'Rage',
	img: 'rage.webp',
	type: 'feature',
	flags: {},
	system: { identifier: 'rage' },
};
const HOWL = {
	id: 'i-howl',
	uuid: 'Actor.grom.Item.i-howl',
	name: 'Howl',
	img: 'howl.webp',
	type: 'feature',
	flags: {},
	system: { identifier: 'howl' },
};

const ref = (item: typeof RAGE) => ({
	identifier: item.system.identifier,
	name: item.name,
	img: item.img,
	uuid: item.uuid,
});
const REASON = { key: 'NIMBLE.rules.useItemFree.cardLine', data: { feature: 'Swiftshift' } };

function offer(fields: Partial<FreeUseOffer> = {}): FreeUseOffer {
	return {
		holder: { uuid: 'Actor.grom', name: 'Grom' },
		items: [ref(RAGE)],
		free: { of: ['uses'], reason: REASON, upcast: true },
		text: '',
		img: 'swift.webp',
		...fields,
	};
}

/** The creature: its use of an item happens when its finish runs, unless `using` says not. */
function grom() {
	const use = { cancel: false, happens: true, finished: 0 };
	const actor = {
		uuid: 'Actor.grom',
		name: 'Grom',
		isOwner: true,
		effects: [],
		items: [RAGE, HOWL],
		prepareItemUse: vi.fn(async (_id: string, options: { onUsed?(): void }) => {
			if (use.cancel) return null;
			return {
				finish: async () => {
					use.finished += 1;
					if (use.happens) options.onUsed?.();
					return use.happens ? { id: 'rage-card' } : null;
				},
			};
		}),
	};
	return { actor, use };
}

function cardWith(events: CardEvent[], movementOffers: MovementOffer[] = []) {
	const card = {
		id: 'turn-card',
		type: 'effectsEnded',
		flags: { nimble: { events } } as Record<string, any>,
		system: { movementOffers },
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				if (path === 'system') Object.assign(card.system, value);
				else foundry.utils.setProperty(card, path, value);
			}
		}),
	};
	return card;
}

const stateOf = (card: ReturnType<typeof cardWith>, id: string) =>
	(cardEventsOf(card as never).find((event) => event.id === id)?.action as { state?: string })
		?.state;

let saved: Record<string, unknown>;

beforeEach(() => {
	saved = {
		fromUuidSync: globals.fromUuidSync,
		user: globals.game.user,
		choose: dependencies.chooseStepItem,
	};
	globals.game.user = { id: 'gm', isGM: true, isActiveGM: true };
	hasRuleCharge.mockReset();
	hasRuleCharge.mockReturnValue(true);
	vi.mocked(ui.notifications!.warn).mockClear();
});

afterEach(() => {
	globals.fromUuidSync = saved.fromUuidSync;
	globals.game.user = saved.user;
	dependencies.chooseStepItem = saved.choose as typeof dependencies.chooseStepItem;
});

function live(actor: ReturnType<typeof grom>['actor']) {
	globals.fromUuidSync = (uuid: string) => (uuid === actor.uuid ? actor : null);
}

describe('freeUseFromLine', () => {
	it('uses the item in its window, free and aimed, on this card, and marks the line used', async () => {
		const { actor } = grom();
		live(actor);
		const line = freeUseLine(
			offer({ free: { of: ['uses'], reason: REASON, upcast: true, noTempHp: true } }),
		);
		const card = cardWith([line]);

		expect(await freeUseFromLine(card, line)).toBe(true);

		expect(actor.prepareItemUse).toHaveBeenCalledWith('i-rage', {
			free: {
				of: ['uses'],
				reason: REASON,
				upcast: true,
				noTempHp: true,
				aimed: true,
				host: { cardId: 'turn-card' },
				lineId: line.id,
			},
			onUsed: expect.any(Function),
		});
		expect(stateOf(card, line.id)).toBe('used');
	});

	it('from before a Form, is refused when the feature that made it is Unusable now', async () => {
		const { actor } = grom();
		const swift = {
			uuid: 'Actor.grom.Item.swift',
			name: 'Swiftshift',
			unusable: UNUSABLE_REASON as UnusableReason | null,
		};
		globals.fromUuidSync = (uuid: string) =>
			uuid === actor.uuid ? actor : uuid === swift.uuid ? swift : null;
		const free = { of: ['uses'], reason: REASON, causedBy: [`${swift.uuid}:rule`] };
		const line = freeUseLine(offer({ free } as never));
		const card = cardWith([line]);

		expect(await freeUseFromLine(card, line)).toBe(false);
		expect(actor.prepareItemUse).not.toHaveBeenCalled();
		expect(ui.notifications?.warn).toHaveBeenCalledWith('Swiftshift: Unusable while transformed');
		expect(stateOf(card, line.id)).toBe('waiting');

		swift.unusable = null;
		expect(await freeUseFromLine(card, line)).toBe(true);
	});

	it('leaves the button when the player closes the window', async () => {
		const { actor, use } = grom();
		live(actor);
		use.cancel = true;
		const line = freeUseLine(offer());
		const card = cardWith([line]);

		expect(await freeUseFromLine(card, line)).toBe(false);
		expect(stateOf(card, line.id)).toBe('waiting');
	});

	it('puts the button back when the use did not happen', async () => {
		const { actor, use } = grom();
		live(actor);
		use.happens = false;
		const line = freeUseLine(offer());
		const card = cardWith([line]);

		expect(await freeUseFromLine(card, line)).toBe(false);
		expect(stateOf(card, line.id)).toBe('waiting');
	});

	it('lets the player choose one of several items', async () => {
		const { actor } = grom();
		live(actor);
		dependencies.chooseStepItem = vi.fn(async (_source, items) => items[1]);
		const line = freeUseLine(offer({ items: [ref(RAGE), ref(HOWL)] }));

		await freeUseFromLine(cardWith([line]), line);

		expect(dependencies.chooseStepItem).toHaveBeenCalledWith(expect.objectContaining({ actor }), [
			RAGE,
			HOWL,
		]);
		expect(actor.prepareItemUse).toHaveBeenCalledWith('i-howl', expect.anything());
	});

	it('with Not for the current form, the click leaves out the item of the form the hero is in now', async () => {
		const { actor } = grom();
		live(actor);
		const line = freeUseLine(offer({ items: [ref(RAGE), ref(HOWL)], notCurrentForm: true }));
		setEffects(actor, actorTransformFromItem(RAGE.system.identifier));
		dependencies.chooseStepItem = vi.fn(async (_source, items) => items[0]);

		await freeUseFromLine(cardWith([line]), line);

		expect(dependencies.chooseStepItem).not.toHaveBeenCalled();
		expect(actor.prepareItemUse).toHaveBeenCalledWith('i-howl', expect.anything());
	});

	it('of two clicks at once, only one uses the item', async () => {
		const { actor, use } = grom();
		live(actor);
		const line = freeUseLine(offer());
		const card = cardWith([line]);

		const results = await Promise.all([freeUseFromLine(card, line), freeUseFromLine(card, line)]);

		expect(results.sort()).toEqual([false, true]);
		expect(use.finished).toBe(1);
	});

	it('with no charge left, says why and uses nothing', async () => {
		const { actor } = grom();
		live(actor);
		hasRuleCharge.mockReturnValue(false);
		const line = freeUseLine(offer({ free: { of: [], reason: REASON, chargePool: 'swift' } }));

		expect(freeUseBlockedReason(line.action as FreeUseAction)).toBe('No Swift charges left');
		expect(await freeUseFromLine(cardWith([line]), line)).toBe(false);
		expect(actor.prepareItemUse).not.toHaveBeenCalled();
		expect(ui.notifications!.warn).toHaveBeenCalledWith('No Swift charges left');
	});

	it('does nothing for a user who does not own the creature', async () => {
		const { actor } = grom();
		actor.isOwner = false;
		live(actor);
		globals.game.user = { id: 'player', isGM: false, isActiveGM: false };
		const line = freeUseLine(offer());

		expect(await freeUseFromLine(cardWith([line]), line)).toBe(false);
		expect(actor.prepareItemUse).not.toHaveBeenCalled();
	});
});

describe('a spell the player chooses', () => {
	const spell = (id: string, name: string, tier: number) => ({
		id,
		uuid: `Actor.tessa.Item.${id}`,
		name,
		img: `${id}.webp`,
		type: 'spell',
		flags: {},
		system: { identifier: id, tier },
	});
	const SPARK = spell('spark', 'Spark', 0);
	const ZAP = spell('zap', 'Zap', 1);
	const FIREBALL = spell('fireball', 'Fireball', 3);
	const METEOR = spell('meteor', 'Meteor', 5);

	function tessa(items: object[], unlocked = 3) {
		const { actor, use } = grom();
		return {
			actor: Object.assign(actor, {
				uuid: 'Actor.grom',
				items,
				system: { resources: { highestUnlockedSpellTier: unlocked } },
			}),
			use,
		};
	}

	const spellOffer = (lowest: number, highest: number, fields: Partial<FreeUseOffer> = {}) =>
		offer({
			items: [],
			spellTiers: { lowest, highest },
			free: { of: ['mana'], reason: REASON, upcast: true, highestTier: highest },
			...fields,
		});

	it('names the tiers on the line when it has no text', () => {
		expect(cardEventText(freeUseLine(spellOffer(0, 0)).text)).toBe('Cast a Cantrip for free');
		expect(cardEventText(freeUseLine(spellOffer(0, 4)).text)).toBe(
			'Cast a spell for free: Cantrip to Tier 4',
		);
	});

	it('lists the known spells in the tiers that the hero has unlocked, and casts the pick with its tier limit', async () => {
		const { actor } = tessa([RAGE, METEOR, FIREBALL, SPARK, ZAP]);
		live(actor as never);
		dependencies.chooseStepItem = vi.fn(async (_source, items) => items[2]);
		const line = freeUseLine(spellOffer(0, 4));

		expect(await freeUseFromLine(cardWith([line]), line)).toBe(true);

		expect(dependencies.chooseStepItem).toHaveBeenCalledWith(expect.anything(), [
			SPARK,
			ZAP,
			FIREBALL,
		]);
		expect(actor.prepareItemUse).toHaveBeenCalledWith('fireball', {
			free: expect.objectContaining({ of: ['mana'], upcast: true, highestTier: 4, aimed: true }),
			onUsed: expect.any(Function),
		});
	});

	it('free of the unlocked tier, also lists the known spells above it', async () => {
		const { actor } = tessa([METEOR, FIREBALL, ZAP], 1);
		live(actor as never);
		dependencies.chooseStepItem = vi.fn(async (_source, items) => items[0]);
		const line = freeUseLine(
			spellOffer(1, 5, {
				free: { of: ['mana', 'unlockedTier'], reason: REASON, upcast: true, highestTier: 5 },
			}),
		);

		expect(await freeUseFromLine(cardWith([line]), line)).toBe(true);

		expect(dependencies.chooseStepItem).toHaveBeenCalledWith(expect.anything(), [
			ZAP,
			FIREBALL,
			METEOR,
		]);
	});

	it('with no spell that fits, the button says why, and the click uses and spends nothing', async () => {
		const { actor } = tessa([SPARK, FIREBALL]);
		live(actor as never);
		const line = freeUseLine(
			spellOffer(1, 2, {
				free: { of: [], reason: REASON, upcast: true, highestTier: 2, chargePool: 'swift' },
			}),
		);
		const card = cardWith([line]);

		expect(freeUseBlockedReason(line.action as FreeUseAction)).toBe(
			'No spell to cast: Tier 1 to Tier 2',
		);
		expect(await freeUseFromLine(card, line)).toBe(false);
		expect(actor.prepareItemUse).not.toHaveBeenCalled();
		expect(stateOf(card, line.id)).toBe('waiting');
	});

	it('Same advantage or disadvantage: the use starts with the roll mode the attack has now', async () => {
		const { actor } = tessa([SPARK]);
		live(actor as never);
		const line = freeUseLine(spellOffer(0, 0, { sameRollMode: true }));
		const card = Object.assign(cardWith([line]), {
			system: {
				movementOffers: [],
				activation: {
					effects: [
						{
							id: 'd',
							type: 'damage',
							roll: { class: 'DamageRoll', options: { rollMode: -2 } },
						},
					],
				},
			},
		});

		await freeUseFromLine(card, line);

		expect(actor.prepareItemUse).toHaveBeenCalledWith(
			'spark',
			expect.objectContaining({ free: expect.objectContaining({ rollMode: -2 }) }),
		);
	});
});

describe('a spell the player chooses, by school', () => {
	const cantrip = (id: string, school: string) => ({
		id,
		uuid: `Actor.tessa.Item.${id}`,
		name: id,
		img: `${id}.webp`,
		type: 'spell',
		flags: {},
		system: { identifier: id, tier: 0, school },
	});
	const SHOCK = cantrip('shock', 'lightning');
	const GUST = cantrip('gust', 'wind');
	const FROST = cantrip('frost', 'ice');
	const MASTER_OF_STORMS = {
		id: 'mos',
		uuid: 'Actor.tessa.Item.mos',
		name: 'Master of Storms',
		type: 'feature',
		flags: {},
		system: {
			identifier: 'master-of-storms',
			rules: [{ type: 'grantSpells', mode: 'auto', schools: ['lightning', 'wind'], tiers: [0] }],
		},
	};

	/** A hero who cast from these schools this turn of the started combat. */
	function tessa(castThisTurn: string[] = []) {
		const { actor } = grom();
		const turnUses = Object.fromEntries(
			castThisTurn.map((school) => [`spellSchool:${school}`, 'fight:2:1']),
		);
		return Object.assign(actor, {
			items: [MASTER_OF_STORMS, SHOCK, GUST, FROST],
			system: { resources: { highestUnlockedSpellTier: 3 } },
			getFlag: (_scope: string, key: string) => (key === 'turnUses' ? turnUses : undefined),
		});
	}

	const schoolOffer = (spellSchools: FreeUseOffer['spellSchools']) =>
		offer({
			items: [],
			spellTiers: { lowest: 0, highest: 0 },
			spellSchools,
			free: { of: ['mana'], reason: REASON, upcast: true, highestTier: 0 },
		});

	let combat: unknown;
	beforeEach(() => {
		combat = globals.game.combat;
		globals.game.combat = { started: true, id: 'fight', round: 2, turn: 1 };
	});
	afterEach(() => {
		globals.game.combat = combat;
	});

	async function listed(
		actor: ReturnType<typeof tessa>,
		spellSchools: FreeUseOffer['spellSchools'],
	) {
		live(actor as never);
		dependencies.chooseStepItem = vi.fn(async (_source, items) => items[0]);
		const line = freeUseLine(schoolOffer(spellSchools));
		await freeUseFromLine(cardWith([line]), line);
		const chosen = vi.mocked(dependencies.chooseStepItem).mock.calls[0]?.[1];
		const used = actor.prepareItemUse.mock.calls[0]?.[0];
		return chosen ? chosen.map((item) => item.id) : used ? [used] : [];
	}

	it("Known schools: only spells of the schools that the hero's features give", async () => {
		expect(await listed(tessa(), { known: true })).toEqual(['gust', 'shock']);
	});

	it('Known schools: a school that the player picked on a feature counts too', async () => {
		const actor = tessa();
		const study = {
			id: 'study',
			type: 'feature',
			system: {
				rules: [
					{
						type: 'grantSpells',
						mode: 'selectSchool',
						schools: ['ice', 'radiant'],
						chosenSchools: ['ice'],
					},
					{ type: 'grantSpells', mode: 'auto', schools: ['known'] },
				],
			},
		};
		actor.items = [...actor.items, study] as never;

		expect(await listed(actor, { known: true })).toEqual(['frost', 'gust', 'shock']);
	});

	it('Not cast this turn: leaves out a school the hero cast from this turn', async () => {
		expect(await listed(tessa(['lightning']), { notCastThisTurn: true })).toEqual([
			'frost',
			'gust',
		]);
	});

	it('both: a known school not cast from this turn', async () => {
		expect(await listed(tessa(['lightning']), { known: true, notCastThisTurn: true })).toEqual([
			'gust',
		]);
	});

	it('outside combat, no school counts as cast this turn', async () => {
		globals.game.combat = null;

		expect(await listed(tessa(['lightning']), { notCastThisTurn: true })).toHaveLength(3);
	});

	it('with no school left, the button says why and casts nothing', () => {
		const actor = tessa(['lightning', 'wind']);
		live(actor as never);
		const line = freeUseLine(schoolOffer({ known: true, notCastThisTurn: true }));

		expect(freeUseBlockedReason(line.action as FreeUseAction)).toBe('No spell to cast: Cantrip');
	});
});

describe('a named spell the hero does not own', () => {
	const MOCKERY_UUID = 'Compendium.nimble.spells.Item.mockery';
	const MOCKERY = {
		identifier: 'vicious-mockery',
		name: 'Vicious Mockery',
		img: 'mockery.webp',
		uuid: MOCKERY_UUID,
	};
	const FLAME_SWORD_UUID = 'Compendium.nimble.items.Item.flame-sword';
	const compendium: Record<string, { type: string; name: string }> = {
		[MOCKERY_UUID]: { type: 'spell', name: 'Vicious Mockery' },
		[FLAME_SWORD_UUID]: { type: 'weapon', name: 'Flame Sword' },
	};

	let config: unknown;
	beforeEach(() => {
		config = globals.CONFIG.Item.documentClass;
		globals.CONFIG.Item.documentClass = class {
			parent: unknown;
			constructor(data: object, { parent }: { parent: unknown }) {
				Object.assign(this, data);
				this.parent = parent;
			}
		};
		globals.fromUuid = vi.fn(async (uuid: string) => {
			const entry = compendium[uuid];
			return entry
				? { ...entry, toObject: () => ({ _id: 'source-id', ...entry, system: { tier: 0 } }) }
				: null;
		});
	});
	afterEach(() => {
		globals.CONFIG.Item.documentClass = config;
		delete globals.fromUuid;
	});

	/** Grom, with no spell, and a `prepareUseOf` that uses the copy. */
	function bard() {
		const { actor } = grom();
		const prepareUseOf = vi.fn(async (_copy: unknown, options: { onUsed?(): void }) => ({
			finish: async () => {
				options.onUsed?.();
				return { id: 'mockery-card' };
			},
		}));
		const owner = Object.assign(actor, { prepareUseOf });
		globals.fromUuidSync = (uuid: string) =>
			uuid === owner.uuid ? owner : (compendium[uuid] ?? null);
		return owner;
	}

	it('with Cast a copy, the button casts a copy of the spell, and the hero gets no item', async () => {
		const actor = bard();
		const line = freeUseLine(offer({ items: [MOCKERY], copyIfNotOwned: true }));
		const card = cardWith([line]);

		expect(freeUseBlockedReason(line.action as FreeUseAction)).toBeNull();
		expect(await freeUseFromLine(card, line)).toBe(true);

		const [copy, options] = actor.prepareUseOf.mock.calls[0] ?? [];
		expect(copy).toMatchObject({
			name: 'Vicious Mockery',
			type: 'spell',
			parent: actor,
			_stats: { compendiumSource: MOCKERY_UUID },
		});
		expect((copy as { _id: string })._id).not.toBe('source-id');
		expect(options).toMatchObject({
			free: { of: ['uses'], aimed: true, host: { cardId: 'turn-card' } },
		});
		expect(actor.prepareItemUse).not.toHaveBeenCalled();
		expect(actor.items).toEqual([RAGE, HOWL]);
		expect(stateOf(card, line.id)).toBe('used');
	});

	it('as a reaction, the copy is prepared with the reaction and its cost of 1 action', async () => {
		const actor = bard();
		const reaction = { of: [], reason: REASON, spendsAction: true, actionCost: 1, reaction: true };
		const line = freeUseLine(offer({ items: [MOCKERY], copyIfNotOwned: true, free: reaction }));

		expect(await freeUseFromLine(cardWith([line]), line)).toBe(true);

		const [, options] = actor.prepareUseOf.mock.calls[0] ?? [];
		expect(options).toMatchObject({
			free: { spendsAction: true, actionCost: 1, reaction: true, host: { cardId: 'turn-card' } },
		});
	});

	it("the hero's own spell of that name goes first", async () => {
		const actor = bard();
		const own = {
			...RAGE,
			id: 'own-mockery',
			name: 'Vicious Mockery',
			system: { identifier: 'vicious-mockery' },
		};
		actor.items = [own] as never;
		const line = freeUseLine(offer({ items: [MOCKERY], copyIfNotOwned: true }));

		await freeUseFromLine(cardWith([line]), line);

		expect(actor.prepareItemUse).toHaveBeenCalledWith('own-mockery', expect.anything());
		expect(actor.prepareUseOf).not.toHaveBeenCalled();
	});

	it('without Cast a copy, or for an item that is not a spell, the hero needs the item', async () => {
		const actor = bard();
		const sword = {
			identifier: 'flame-sword',
			name: 'Flame Sword',
			img: null,
			uuid: FLAME_SWORD_UUID,
		};
		const plain = freeUseLine(offer({ items: [MOCKERY] }));
		const weapon = freeUseLine(offer({ items: [sword], copyIfNotOwned: true }));

		expect(await freeUseFromLine(cardWith([plain]), plain)).toBe(false);
		expect(await freeUseFromLine(cardWith([weapon]), weapon)).toBe(false);
		expect(actor.prepareUseOf).not.toHaveBeenCalled();
	});
});

describe('Choose one', () => {
	const CHOICE: LineChoice = { name: 'swiftshift', holderUuid: 'Actor.grom' };

	function moveLine(choice: LineChoice, nodeId = 'node-1'): CardEvent {
		return {
			id: `movementOffer.${nodeId}`,
			kind: 'movementOffer',
			icon: 'fa-solid fa-person-running',
			text: { key: 'NIMBLE.chat.events.movementOffer.text', data: { name: 'Swift Move' } },
			action: { kind: 'movementOffer', node: { id: nodeId } as never, offers: [], choice },
			at: 2,
		};
	}

	const openOffer = (nodeId: string) =>
		({ id: `${nodeId}.token`, nodeId, tokenUuid: 'Token.grom', state: 'open', spaces: 6 }) as never;

	it('using one removes the other lines of that name and creature, and their moves', async () => {
		const { actor } = grom();
		live(actor);
		const used = freeUseLine(offer({ choice: CHOICE }));
		const other = freeUseLine(offer({ choice: CHOICE, items: [ref(HOWL)] }));
		const elsewhere = freeUseLine(offer({ choice: { ...CHOICE, holderUuid: 'Actor.kai' } }));
		const plain = freeUseLine(offer());
		const card = cardWith(
			[used, other, elsewhere, plain, moveLine(CHOICE)],
			[openOffer('node-1'), openOffer('node-2')],
		);

		await freeUseFromLine(card, used);

		expect(cardEventsOf(card as never).map((event) => event.id)).toEqual([
			used.id,
			elsewhere.id,
			plain.id,
		]);
		expect(card.system.movementOffers.map((each: MovementOffer) => each.state)).toEqual([
			'lapsed',
			'open',
		]);
	});

	it('a cancel removes nothing', async () => {
		const { actor, use } = grom();
		live(actor);
		use.cancel = true;
		const used = freeUseLine(offer({ choice: CHOICE }));
		const other = freeUseLine(offer({ choice: CHOICE }));
		const card = cardWith([used, other]);

		await freeUseFromLine(card, used);

		expect(cardEventsOf(card as never)).toHaveLength(2);
	});

	it('a taken move removes the free uses of its name', async () => {
		const waiting = freeUseLine(offer({ choice: CHOICE }));
		const move = moveLine(CHOICE);
		const card = cardWith([waiting, move], [openOffer('node-1')]);

		await closeChoice(card, move.id, CHOICE);

		expect(cardEventsOf(card as never).map((event) => event.id)).toEqual([move.id]);
		expect(card.system.movementOffers[0].state).toBe('open');
	});
});
