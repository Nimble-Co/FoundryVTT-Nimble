import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SYSTEM_ID } from '#system';
import { UNUSABLE_REASON } from '#utils/actorTransformation/unusableReason.js';

import { setUserIsGm } from '../../../../tests/fixtures/unidentifiedObject.ts';
import { NimbleBaseItem } from '../base.svelte.js';
import { NimbleObjectItem } from '../object.js';

const SCHOOL = 'fire';

interface ScrollOverrides {
	/** Spells the wielder already carries. A fire spell waives the Arcana check. */
	actorSpellSchools?: string[];
	/** Absent for an actor type that cannot roll a skill check at all. */
	rollSkillCheck?: ReturnType<typeof vi.fn> | null;
	quantity?: number;
	isEmbedded?: boolean;
	/** Omitted flags make an ordinary object rather than a scroll. */
	isScroll?: boolean;
}

function createScroll(overrides: ScrollOverrides = {}) {
	const {
		actorSpellSchools = [],
		rollSkillCheck = vi.fn(async () => ({
			roll: { total: 15 },
			rollData: { visibilityMode: 'publicroll' },
		})),
		quantity = 1,
		isEmbedded = true,
		isScroll = true,
	} = overrides;

	const actor = {
		type: 'character',
		items: actorSpellSchools.map((school) => ({ type: 'spell', system: { school } })),
		...(rollSkillCheck ? { rollSkillCheck } : {}),
	};

	const scroll = new NimbleObjectItem({
		name: 'Scroll of Fireball',
		type: 'object',
		system: { quantity, activation: {} },
		flags: isScroll
			? { [SYSTEM_ID]: { spellScroll: { spellUuid: 'Item.fireball', school: SCHOOL, tier: 3 } } }
			: {},
	} as never);

	Object.assign(scroll, {
		actor,
		isEmbedded,
		update: vi.fn(async () => undefined),
		delete: vi.fn(async () => undefined),
	});

	return scroll as NimbleObjectItem & {
		actor: typeof actor;
		update: ReturnType<typeof vi.fn>;
		delete: ReturnType<typeof vi.fn>;
	};
}

function stubChatMessage() {
	const create = vi.fn(async () => ({ id: 'arcana-message' }));
	const applyMode = vi.fn();

	Object.assign((globalThis as unknown as { ChatMessage: object }).ChatMessage, {
		create,
		applyMode,
		getSpeaker: vi.fn(() => ({})),
	});

	return { create, applyMode };
}

function confirmDialog() {
	return foundry.applications.api.DialogV2.confirm as unknown as ReturnType<typeof vi.fn>;
}

type DiceSoNiceMock = { waitFor3DAnimationByMessageID: ReturnType<typeof vi.fn> } | undefined;

function setDiceSoNice(dice3d: DiceSoNiceMock): void {
	(globalThis as unknown as { game: { dice3d?: DiceSoNiceMock } }).game.dice3d = dice3d;
}

function setResourceSpendingAutomation(enabled: boolean): void {
	(
		globalThis as unknown as { game: { settings?: { get: ReturnType<typeof vi.fn> } } }
	).game.settings = { get: vi.fn(() => enabled) };
}

describe('NimbleObjectItem.activate', () => {
	let baseActivate: ReturnType<typeof vi.fn>;
	let chat: ReturnType<typeof stubChatMessage>;

	beforeEach(() => {
		vi.restoreAllMocks();

		// The base use reports only whether a card was posted.
		baseActivate = vi.fn().mockResolvedValue({ id: 'chat-1' });
		vi.spyOn(NimbleBaseItem.prototype, 'prepareUse').mockResolvedValue({
			finish: baseActivate,
		} as never);

		chat = stubChatMessage();
		confirmDialog().mockResolvedValue(true);

		setDiceSoNice(undefined);
		setResourceSpendingAutomation(true);
	});

	describe('an object that is not a scroll', () => {
		it('activates normally, with no prompt and nothing consumed', async () => {
			const object = createScroll({ isScroll: false });

			await object.activate();

			expect(baseActivate).toHaveBeenCalled();
			expect(confirmDialog()).not.toHaveBeenCalled();
			expect(object.delete).not.toHaveBeenCalled();
		});
	});

	describe('a weapon', () => {
		function createWeapon(equipped: boolean, actorType = 'character') {
			const weapon = new NimbleObjectItem({
				name: 'Longsword',
				type: 'object',
				system: { objectType: 'weapon', equipped, activation: {} },
			} as never);
			Object.assign(weapon, { actor: { type: actorType, items: [] }, isEmbedded: true });
			return weapon;
		}

		it('attacks when equipped', async () => {
			await createWeapon(true).activate();

			expect(baseActivate).toHaveBeenCalled();
		});

		it('refuses with a warning and rolls nothing when not equipped', async () => {
			const warn = vi.spyOn(ui.notifications as never as { warn: () => void }, 'warn');

			expect(await createWeapon(false).activate()).toBeNull();

			expect(baseActivate).not.toHaveBeenCalled();
			expect(warn).toHaveBeenCalledWith('Longsword is currently not equipped.');
		});

		it('names an unidentified weapon to a player by its unidentified name', async () => {
			setUserIsGm(false);
			const warn = vi.spyOn(ui.notifications as never as { warn: () => void }, 'warn');
			const weapon = createWeapon(false);
			Object.assign(weapon.system, { identified: false, unidentifiedName: 'Old Sword' });

			await weapon.activate();

			expect(warn).toHaveBeenCalledWith('Old Sword is currently not equipped.');
		});

		it('leaves a weapon an NPC carries alone', async () => {
			await createWeapon(false, 'npc').activate();

			expect(baseActivate).toHaveBeenCalled();
		});
	});

	// The rulebook's one exemption from the check.
	describe('a wielder who knows the school', () => {
		it('asks before spending the scroll', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });

			await scroll.activate();

			expect(confirmDialog()).toHaveBeenCalled();
			expect(scroll.actor.rollSkillCheck).not.toHaveBeenCalled();
		});

		it('names an unidentified scroll to a player by its unidentified name', async () => {
			setUserIsGm(false);
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });
			Object.assign(scroll.system, { identified: false, unidentifiedName: 'Old Scroll' });

			await scroll.activate();

			expect(confirmDialog()).toHaveBeenCalledWith(
				expect.objectContaining({
					window: { title: 'Old Scroll' },
					content: expect.stringContaining('Old Scroll'),
				}),
			);
		});

		it('leaves the scroll alone when the confirmation is declined', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });
			confirmDialog().mockResolvedValue(false);

			expect(await scroll.activate()).toBeNull();

			expect(baseActivate).not.toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();
		});

		it('casts the spell and consumes the scroll once confirmed', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });

			await scroll.activate();

			expect(baseActivate).toHaveBeenCalled();
			expect(scroll.delete).toHaveBeenCalled();
		});

		// The confirmation is the commit point, not the card. A `skipRollDialog`
		// spell, or any scroll used with Alt held, posts no dialog to back out of.
		it('consumes the scroll even when the activation posts no card', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });
			baseActivate.mockResolvedValue(null as never);

			await scroll.activate();

			expect(scroll.delete).toHaveBeenCalled();
		});
	});

	describe('a wielder who knows no spell of the school', () => {
		it('rolls the Arcana check instead of asking for confirmation', async () => {
			const scroll = createScroll();

			await scroll.activate();

			expect(scroll.actor.rollSkillCheck).toHaveBeenCalledWith('arcana', expect.any(Object));
			expect(confirmDialog()).not.toHaveBeenCalled();
		});

		it('casts the spell and consumes the scroll on a passing roll', async () => {
			const scroll = createScroll();

			await scroll.activate();

			expect(baseActivate).toHaveBeenCalled();
			expect(scroll.delete).toHaveBeenCalled();
		});

		it('names an unidentified scroll by its unidentified name in chat', async () => {
			const scroll = createScroll();
			Object.assign(scroll.system, { identified: false, unidentifiedName: 'Old Scroll' });

			await scroll.activate();

			expect(chat.create).toHaveBeenCalledWith(
				expect.objectContaining({ flavor: expect.stringMatching(/^Old Scroll: /) }),
			);
		});

		// "on a failure, it is wasted": the scroll is spent, the spell never happens.
		it('wastes the scroll without casting on a failing roll', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({ roll: { total: 9 }, rollData: {} })),
			});

			expect(await scroll.activate()).toBeNull();

			expect(baseActivate).not.toHaveBeenCalled();
			expect(scroll.delete).toHaveBeenCalled();
		});

		it('treats a total of exactly the DC as a pass', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({ roll: { total: 10 }, rollData: {} })),
			});

			await scroll.activate();

			expect(baseActivate).toHaveBeenCalled();
		});

		// Core:219: a natural 1 always fails and a natural 20 always succeeds.
		it('fails on a natural 1, whatever the total', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({
					roll: { total: 12, terms: [{ faces: 20, results: [{ result: 1, active: true }] }] },
					rollData: {},
				})),
			});

			expect(await scroll.activate()).toBeNull();

			expect(baseActivate).not.toHaveBeenCalled();
		});

		it('passes on a natural 20, whatever the total', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({
					roll: { total: 8, terms: [{ faces: 20, results: [{ result: 20, active: true }] }] },
					rollData: {},
				})),
			});

			await scroll.activate();

			expect(baseActivate).toHaveBeenCalled();
		});

		// A check the player never agreed to must not spend anything.
		it('leaves the scroll alone when the check dialog is closed', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({ roll: null, rollData: null })),
			});

			expect(await scroll.activate()).toBeNull();

			expect(baseActivate).not.toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();
			expect(chat.create).not.toHaveBeenCalled();
		});

		it('follows the roll mode the GM configured, so a hidden roll stays hidden', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({
					roll: { total: 15 },
					rollData: { visibilityMode: 'blindroll' },
				})),
			});

			await scroll.activate();

			expect(chat.applyMode).toHaveBeenCalledWith(expect.any(Object), 'blind');
		});

		// Dice So Nice animates after the message exists, so a prompt opened right away
		// would sit over rolling dice and give the result away.
		it('holds the outcome until the dice have finished rolling', async () => {
			const scroll = createScroll();
			let finishAnimation = () => {};
			const waitFor3DAnimationByMessageID = vi.fn(
				() =>
					new Promise<void>((resolve) => {
						finishAnimation = resolve;
					}),
			);
			setDiceSoNice({ waitFor3DAnimationByMessageID });

			const activation = scroll.activate();
			await vi.waitFor(() =>
				expect(waitFor3DAnimationByMessageID).toHaveBeenCalledWith('arcana-message'),
			);

			expect(baseActivate).not.toHaveBeenCalled();

			finishAnimation();
			await activation;

			expect(baseActivate).toHaveBeenCalled();
		});

		// Knowing a spell of the school is the rulebook's only exemption, so an actor
		// that cannot roll must not be waved through.
		it('throws for an actor that cannot roll a skill check', async () => {
			const scroll = createScroll({ rollSkillCheck: null });

			await expect(scroll.activate()).rejects.toThrow(/Arcana check/);

			expect(baseActivate).not.toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();
		});
	});

	describe('consumption', () => {
		it('spends one of a stack rather than deleting it', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL], quantity: 3 });

			await scroll.activate();

			expect(scroll.update).toHaveBeenCalledWith({ 'system.quantity': 2 });
			expect(scroll.delete).not.toHaveBeenCalled();
		});

		it('leaves an unowned scroll alone, since there is no sheet to spend it from', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL], isEmbedded: false });

			await scroll.activate();

			expect(scroll.delete).not.toHaveBeenCalled();
		});

		it('leaves the scroll in place when resource spending automation is off', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });
			setResourceSpendingAutomation(false);

			await scroll.activate();

			expect(baseActivate).toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();
		});
	});

	describe('a prepared use of a scroll', () => {
		it('keeps the scroll when it is dropped after the confirmation', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });

			const use = await scroll.prepareUse();

			expect(use).not.toBeNull();
			expect(confirmDialog()).toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();
			expect(baseActivate).not.toHaveBeenCalled();
		});

		it('shows a failed Arcana check, and wastes the scroll, only when it is finished', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({ roll: { total: 9 }, rollData: {} })),
			});

			const use = await scroll.prepareUse();
			expect(chat.create).not.toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();

			expect(await use?.finish()).toBeNull();
			expect(scroll.actor.rollSkillCheck).toHaveBeenCalledTimes(1);
			expect(chat.create).toHaveBeenCalledTimes(1);
			expect(scroll.delete).toHaveBeenCalled();
			expect(baseActivate).not.toHaveBeenCalled();
		});

		it('is stopped when the check dialog is closed', async () => {
			const scroll = createScroll({
				rollSkillCheck: vi.fn(async () => ({ roll: null, rollData: null })),
			});

			expect(await scroll.prepareUse()).toBeNull();
		});
	});

	describe('a scroll that is Unusable', () => {
		/** As the actor's preparation marks it when a Form that keeps no item starts. */
		const inWolfForm = (scroll: ReturnType<typeof createScroll>) => {
			scroll.unusable = UNUSABLE_REASON;
		};
		const REFUSAL = 'Scroll of Fireball: Unusable while transformed';

		it('is refused before its prompt, and the scroll stays', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });
			inWolfForm(scroll);
			const warn = vi.spyOn(ui.notifications as never as { warn: () => void }, 'warn');

			expect(await scroll.activate()).toBeNull();

			expect(warn).toHaveBeenCalledWith(REFUSAL);
			expect(confirmDialog()).not.toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();

			scroll.unusable = null;
			await scroll.activate();
			expect(confirmDialog()).toHaveBeenCalled();
		});

		it('stays when a Form starts while its prompt is open', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });
			confirmDialog().mockImplementation(async () => {
				inWolfForm(scroll);
				return true;
			});

			expect(await scroll.activate()).toBeNull();

			expect(baseActivate).not.toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();
		});

		it("stays when a Form starts while the spell's window is open", async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });
			vi.spyOn(NimbleBaseItem.prototype, 'prepareUse').mockImplementation(async () => {
				inWolfForm(scroll);
				return null;
			});

			expect(await scroll.activate()).toBeNull();

			expect(scroll.delete).not.toHaveBeenCalled();
		});
	});

	describe('a macro-driven activation', () => {
		it('runs the macro path untouched, spending nothing', async () => {
			const scroll = createScroll({ actorSpellSchools: [SCHOOL] });

			await scroll.activate({ executeMacro: true });

			expect(confirmDialog()).not.toHaveBeenCalled();
			expect(scroll.delete).not.toHaveBeenCalled();
		});
	});
});

interface ObjectStubOverrides {
	name?: string;
	objectSizeType?: string;
	quantity?: number;
	containerId?: string;
	isContainer?: boolean;
}

/**
 * A plain object item. The Foundry mock assigns the construction data straight
 * onto the document, so `system` here is what the code under test reads.
 */
function createObject(id: string, overrides: ObjectStubOverrides = {}) {
	const {
		name = id,
		objectSizeType = 'slots',
		quantity = 1,
		containerId = '',
		isContainer = false,
	} = overrides;

	const item = new NimbleObjectItem({
		_id: id,
		id,
		name,
		type: 'object',
		system: {
			objectSizeType,
			quantity,
			containerId,
			container: { enabled: isContainer, requiresEquipped: false },
			activation: {},
		},
	} as never);

	// The base mock's `updateSource` is a no-op, but `_preCreate` relies on it to
	// rewrite the incoming document before it is stored.
	Object.assign(item, {
		update: vi.fn(async () => undefined),
		updateSource: (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(item, path, value);
			}
		},
	});

	return item as NimbleObjectItem & { update: ReturnType<typeof vi.fn> };
}

function attachActor(items: NimbleObjectItem[]) {
	const updateEmbeddedDocuments = vi.fn(async () => []);
	const collection = Object.assign(items, {
		get: (id: string) => items.find((item) => item.id === id),
	});
	const actor = { items: collection, updateEmbeddedDocuments };

	for (const item of items) {
		Object.assign(item, { actor, isEmbedded: true });
	}

	return { actor, updateEmbeddedDocuments };
}

const DELETING_USER_ID = 'test-user-id';
const DELETING_USER = { id: DELETING_USER_ID } as never;

describe('NimbleObjectItem.confirmDeleteWithContents', () => {
	const confirmDialog = vi.mocked(foundry.applications.api.DialogV2.confirm);

	beforeEach(() => {
		confirmDialog.mockReset();
	});

	it('asks before a container that holds something is deleted, and writes nothing yet', async () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const { updateEmbeddedDocuments } = attachActor([bag, armor]);
		confirmDialog.mockResolvedValue(true);

		expect(await bag.confirmDeleteWithContents()).toBe(true);
		expect(confirmDialog).toHaveBeenCalled();
		// The contents are freed in `_onDelete`, once the delete has actually happened.
		expect(updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('refuses the deletion when the confirmation is declined', async () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		attachActor([bag, armor]);
		confirmDialog.mockResolvedValue(false);

		expect(await bag.confirmDeleteWithContents()).toBe(false);
	});

	it('asks nothing when the container is empty', async () => {
		const bag = createObject('bag', { isContainer: true });
		const sword = createObject('sword');
		attachActor([bag, sword]);

		expect(await bag.confirmDeleteWithContents()).toBe(true);
		expect(confirmDialog).not.toHaveBeenCalled();
	});

	it('asks nothing for an object that was never a container', async () => {
		const sword = createObject('sword');
		const chalk = createObject('chalk', { containerId: 'sword' });
		attachActor([sword, chalk]);

		expect(await sword.confirmDeleteWithContents()).toBe(true);
		expect(confirmDialog).not.toHaveBeenCalled();
	});
});

describe('NimbleObjectItem._onDelete', () => {
	type OnDeleteHost = { _onDelete?: ReturnType<typeof vi.fn> };
	let baseOnDelete: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		baseOnDelete = vi.fn();
		(NimbleBaseItem.prototype as unknown as OnDeleteHost)._onDelete = baseOnDelete;
	});

	afterEach(() => {
		delete (NimbleBaseItem.prototype as unknown as OnDeleteHost)._onDelete;
	});

	it('clears the container reference on everything the deleted container held', async () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const sword = createObject('sword');
		const { updateEmbeddedDocuments } = attachActor([bag, armor, sword]);

		bag._onDelete({} as never, DELETING_USER_ID);
		await vi.waitFor(() => expect(updateEmbeddedDocuments).toHaveBeenCalled());

		expect(baseOnDelete).toHaveBeenCalled();
		expect(updateEmbeddedDocuments).toHaveBeenCalledWith('Item', [
			{ _id: 'armor', 'system.containerId': '' },
		]);
	});

	it('leaves the write to the deleting client', () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const { updateEmbeddedDocuments } = attachActor([bag, armor]);

		bag._onDelete({} as never, 'a-different-user');

		expect(updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('writes nothing when the deleted object was never a container', () => {
		const sword = createObject('sword');
		const chalk = createObject('chalk', { containerId: 'sword' });
		const { updateEmbeddedDocuments } = attachActor([sword, chalk]);

		sword._onDelete({} as never, DELETING_USER_ID);

		expect(updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('leaves out contents that are being deleted in the same batch', async () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const rope = createObject('rope', { containerId: 'bag' });
		const { updateEmbeddedDocuments } = attachActor([bag, armor, rope]);

		bag._onDelete({ ids: ['bag', 'armor'] } as never, DELETING_USER_ID);
		await vi.waitFor(() => expect(updateEmbeddedDocuments).toHaveBeenCalled());

		expect(updateEmbeddedDocuments).toHaveBeenCalledWith('Item', [
			{ _id: 'rope', 'system.containerId': '' },
		]);
	});

	it('writes nothing when the whole container went in one batch', () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const { updateEmbeddedDocuments } = attachActor([bag, armor]);

		bag._onDelete({ ids: ['bag', 'armor'] } as never, DELETING_USER_ID);

		expect(updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('reports a failed spill rather than leaving it silent', async () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const { actor } = attachActor([bag, armor]);
		actor.updateEmbeddedDocuments.mockRejectedValue(new Error('no permission'));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.mocked(ui.notifications.error).mockClear();

		bag._onDelete({} as never, DELETING_USER_ID);

		await vi.waitFor(() =>
			expect(ui.notifications.error).toHaveBeenCalledWith(
				expect.stringContaining('Could not empty bag'),
			),
		);
	});
});

describe('NimbleObjectItem container configuration', () => {
	type UpdateHooks = {
		_preUpdate?: ReturnType<typeof vi.fn>;
		_onUpdate?: ReturnType<typeof vi.fn>;
	};
	let basePreUpdate: ReturnType<typeof vi.fn>;

	// `_preUpdate` is protected, so the test reaches it the way Foundry does.
	function preUpdate(item: NimbleObjectItem, changed: Record<string, unknown>) {
		const hook = item as unknown as {
			_preUpdate(
				changed: Record<string, unknown>,
				options: never,
				user: never,
			): Promise<boolean | undefined>;
		};

		return hook._preUpdate(changed, {} as never, DELETING_USER);
	}

	beforeEach(() => {
		basePreUpdate = vi.fn(async () => undefined);
		(NimbleBaseItem.prototype as unknown as UpdateHooks)._preUpdate = basePreUpdate;
		(NimbleBaseItem.prototype as unknown as UpdateHooks)._onUpdate = vi.fn();
		vi.mocked(ui.notifications.warn).mockClear();
	});

	afterEach(() => {
		delete (NimbleBaseItem.prototype as unknown as UpdateHooks)._preUpdate;
		delete (NimbleBaseItem.prototype as unknown as UpdateHooks)._onUpdate;
	});

	it('refuses to make a stored object a container', async () => {
		const bag = createObject('bag', { isContainer: true });
		const pouch = createObject('pouch', { containerId: 'bag' });
		attachActor([bag, pouch]);

		expect(await preUpdate(pouch, { system: { container: { enabled: true } } })).toBe(false);
		expect(ui.notifications.warn).toHaveBeenCalled();
	});

	it('lets an object carried loose become a container', async () => {
		const pouch = createObject('pouch');
		attachActor([pouch]);

		expect(await preUpdate(pouch, { system: { container: { enabled: true } } })).toBeUndefined();
		expect(basePreUpdate).toHaveBeenCalled();
	});

	it('releases the contents when the container box is unticked', async () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const { updateEmbeddedDocuments } = attachActor([bag, armor]);
		bag.system.container.enabled = false;

		bag._onUpdate({ system: { container: { enabled: false } } }, {} as never, DELETING_USER_ID);
		await vi.waitFor(() => expect(updateEmbeddedDocuments).toHaveBeenCalled());

		expect(updateEmbeddedDocuments).toHaveBeenCalledWith('Item', [
			{ _id: 'armor', 'system.containerId': '' },
		]);
	});

	it('leaves the contents alone when some other field changes', () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const { updateEmbeddedDocuments } = attachActor([bag, armor]);

		bag._onUpdate({ system: { container: { capacity: 4 } } }, {} as never, DELETING_USER_ID);

		expect(updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it('leaves the release to the client that made the change', () => {
		const bag = createObject('bag', { isContainer: true });
		const armor = createObject('armor', { containerId: 'bag' });
		const { updateEmbeddedDocuments } = attachActor([bag, armor]);
		bag.system.container.enabled = false;

		bag._onUpdate({ system: { container: { enabled: false } } }, {} as never, 'a-different-user');

		expect(updateEmbeddedDocuments).not.toHaveBeenCalled();
	});
});

/**
 * Equipping writes the rules and the equipped flag together. Two writes could half
 * succeed, so what these assert is the single `update` as much as its contents.
 */
describe('NimbleObjectItem.toggleEquipment', () => {
	function makeEquippable(equipped: boolean) {
		const update = vi.fn(async () => undefined);
		const withEquipState = vi.fn((on: boolean) => [
			{ id: 'rule-1', type: 'armorClass', disabled: !on },
		]);
		const item = { system: { equipped }, rules: { withEquipState }, update };

		return {
			update,
			toggle: () => NimbleObjectItem.prototype.toggleEquipment.call(item as never),
		};
	}

	it('equips and enables the rules in one write', async () => {
		const { update, toggle } = makeEquippable(false);

		await toggle();

		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith({
			'system.rules': [{ id: 'rule-1', type: 'armorClass', disabled: false }],
			'system.equipped': true,
		});
	});

	it('unequips and disables the rules in one write', async () => {
		const { update, toggle } = makeEquippable(true);

		await toggle();

		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith({
			'system.rules': [{ id: 'rule-1', type: 'armorClass', disabled: true }],
			'system.equipped': false,
		});
	});
});

type PreCreateHost = { _preCreate?: ReturnType<typeof vi.fn> };

/** Foundry's own Item, which NimbleBaseItem extends. */
const foundryItem = Object.getPrototypeOf(NimbleBaseItem.prototype) as object;

function standInCorePreCreate() {
	const preCreate = vi.fn(async () => true);
	(foundryItem as PreCreateHost)._preCreate = preCreate;
	return preCreate;
}

describe('NimbleObjectItem._preCreate stacking', () => {
	let basePreCreate: ReturnType<typeof vi.fn>;

	// `_preCreate` lives on Foundry's own Item, above NimbleBaseItem, and the test mock has none.
	// Stand one in for the block instead.
	beforeEach(() => {
		vi.restoreAllMocks();
		basePreCreate = standInCorePreCreate();
	});

	afterEach(() => {
		delete (foundryItem as PreCreateHost)._preCreate;
	});

	/**
	 * `_preCreate` runs before the document joins the collection, so the incoming
	 * item is given the actor without being listed among what is already carried.
	 */
	function dropOnto(carried: NimbleObjectItem[], incoming: NimbleObjectItem) {
		const { actor } = attachActor(carried);
		Object.assign(incoming, { actor, isEmbedded: true });

		return incoming._preCreate({} as never, {} as never, {} as never);
	}

	it('does not fold a stack into a container of the same name', async () => {
		const pack = createObject('pack', {
			name: 'Torch',
			objectSizeType: 'smallSized',
			isContainer: true,
		});
		const dropped = createObject('dropped-torch', {
			name: 'Torch',
			objectSizeType: 'smallSized',
			quantity: 3,
		});

		await dropOnto([pack], dropped);

		expect(pack.update).not.toHaveBeenCalled();
		expect(basePreCreate).toHaveBeenCalled();
	});

	it('does not fold a container into a stack of the same name', async () => {
		const stack = createObject('loose-torch', {
			name: 'Torch',
			objectSizeType: 'smallSized',
			quantity: 3,
		});
		const dropped = createObject('dropped-pack', {
			name: 'Torch',
			objectSizeType: 'smallSized',
			isContainer: true,
		});

		await dropOnto([stack], dropped);

		expect(stack.update).not.toHaveBeenCalled();
		expect(basePreCreate).toHaveBeenCalled();
	});

	it('folds a new stack into one already carried in the same place', async () => {
		const carried = createObject('carried-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
			quantity: 3,
		});
		const dropped = createObject('dropped-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
		});

		expect(await dropOnto([carried], dropped)).toBe(false);
		expect(carried.update).toHaveBeenCalledWith({ 'system.quantity': 4 });
		expect(basePreCreate).not.toHaveBeenCalled();
	});

	it('keeps a new stack out of an identical one stored in a container', async () => {
		const quivered = createObject('quivered-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
			quantity: 3,
			containerId: 'quiver',
		});
		const dropped = createObject('dropped-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
		});

		await dropOnto([quivered], dropped);

		// Arrows in a quiver and arrows on the belt are separate piles.
		expect(quivered.update).not.toHaveBeenCalled();
		expect(basePreCreate).toHaveBeenCalled();
	});

	it('folds into the stack inside the container when the new one is stored there too', async () => {
		const quiver = createObject('quiver', { isContainer: true });
		const quivered = createObject('quivered-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
			quantity: 3,
			containerId: 'quiver',
		});
		const dropped = createObject('dropped-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
			containerId: 'quiver',
		});

		expect(await dropOnto([quiver, quivered], dropped)).toBe(false);
		expect(quivered.update).toHaveBeenCalledWith({ 'system.quantity': 4 });
	});

	it('discards a container id that names nothing this actor carries', async () => {
		const dropped = createObject('copied-armor', { containerId: 'a-bag-on-another-actor' });

		await dropOnto([], dropped);

		expect(dropped.system.containerId).toBe('');
	});

	it('discards a container id that names an object which is not a container', async () => {
		const sword = createObject('sword');
		const dropped = createObject('copied-armor', { containerId: 'sword' });

		await dropOnto([sword], dropped);

		expect(dropped.system.containerId).toBe('');
	});

	it('keeps a container id that names a container this actor carries', async () => {
		const bag = createObject('bag', { isContainer: true });
		const dropped = createObject('armor', { containerId: 'bag' });

		await dropOnto([bag], dropped);

		expect(dropped.system.containerId).toBe('bag');
	});

	it('puts a copied-out stack back in the loose pile rather than keeping it stranded', async () => {
		const loose = createObject('loose-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
			quantity: 3,
		});
		const dropped = createObject('copied-arrows', {
			name: 'Arrows',
			objectSizeType: 'stackable',
			containerId: 'a-quiver-on-another-actor',
		});

		expect(await dropOnto([loose], dropped)).toBe(false);
		expect(loose.update).toHaveBeenCalledWith({ 'system.quantity': 4 });
	});
});

describe('NimbleObjectItem._preCreate and the parts of a Form', () => {
	beforeEach(() => {
		standInCorePreCreate();
	});

	afterEach(() => {
		delete (foundryItem as PreCreateHost)._preCreate;
	});

	const partOf = (item: NimbleObjectItem, formId: string) =>
		Object.assign(item, { flags: { [SYSTEM_ID]: { form: formId } } });
	const arrows = (id: string) =>
		createObject(id, { name: 'Arrows', objectSizeType: 'stackable', quantity: 3 });

	function create(carried: NimbleObjectItem[], incoming: NimbleObjectItem, options: object = {}) {
		const { actor } = attachActor(carried);
		Object.assign(incoming, { actor, isEmbedded: true });
		return incoming._preCreate({} as never, options as never, {} as never);
	}

	it('does not put a received object in a stack of the Form, so it stays after the end', async () => {
		const actorTransformArrows = partOf(arrows('form-arrows'), 'owlForm');

		expect(await create([actorTransformArrows], arrows('given-arrows'))).not.toBe(false);
		expect(actorTransformArrows.update).not.toHaveBeenCalled();
	});

	it('does not put a part of the Form that the module makes in a stack of the actor', async () => {
		const own = arrows('own-arrows');
		const actorTransformArrows = partOf(arrows('form-arrows'), 'owlForm');

		const made = await create([own], actorTransformArrows, {
			keepId: true,
			nimble: { actorTransformPart: true },
		});

		expect(made).not.toBe(false);
		expect(own.update).not.toHaveBeenCalled();
		expect(
			(actorTransformArrows.flags as Record<string, Record<string, unknown>>)[SYSTEM_ID]?.form,
		).toBe('owlForm');
	});

	it('makes a copy of a part of a Form that another create makes into a normal item', async () => {
		const given = partOf(createObject('given-staff', { name: 'Staff' }), 'owlForm');

		await create([], given, { keepId: true });

		expect(
			typeof (given.flags as Record<string, Record<string, unknown>>)[SYSTEM_ID]?.form,
		).not.toBe('string');
	});
});
