import { describe, expect, it } from 'vitest';
import { itemsAfterDrop } from '#utils/documents/itemsAfterDrop.js';
import {
	damageTypeChoices,
	getDamageOutcomeRecipients,
	getEndableConditions,
	getMoveKinds,
	getMoveRecipients,
	getNodeOptions,
	getSaveRollModes,
	getSelfAppliesOptions,
	getUseItemFreeOf,
	getUseItemWhen,
	hasWhoTakesIt,
	moveStepFields,
	toggleInList,
} from '../itemActivationEffectsConfigTabHelpers.js';

const values = (node: { type?: string } | null) => getNodeOptions(node).map(({ value }) => value);

describe('getNodeOptions', () => {
	it('offers a Wound step at the root, under a damage and under a save', () => {
		expect(values(null)).toContain('wound');
		expect(values({ type: 'damage' })).toContain('wound');
		expect(values({ type: 'savingThrow' })).toContain('wound');
	});

	it('offers an End Conditions step in the same three places', () => {
		expect(values(null)).toContain('endConditions');
		expect(values({ type: 'damage' })).toContain('endConditions');
		expect(values({ type: 'savingThrow' })).toContain('endConditions');
		expect(getNodeOptions(null).find(({ value }) => value === 'endConditions')?.label).toBe(
			'End Conditions',
		);
	});

	it('names the Wound step in the picker', () => {
		expect(getNodeOptions(null).find(({ value }) => value === 'wound')?.label).toBe('Wound');
	});
});

describe('the End Conditions step editor', () => {
	it('lists every condition but the states the system sets', () => {
		const ids = getEndableConditions().map(({ value }) => value);

		expect(ids).toEqual(expect.arrayContaining(['dazed', 'grappled', 'invisible']));
		expect(ids).not.toContain('concentration');
		expect(ids).not.toContain('dying');
		expect(ids).not.toContain('wounded');
	});

	it('adds a condition to the list, and takes it out again', () => {
		expect(toggleInList(['dazed'], 'poisoned')).toEqual(['dazed', 'poisoned']);
		expect(toggleInList(['dazed', 'poisoned'], 'dazed')).toEqual(['poisoned']);
	});
});

describe('the Applies choice of a step for the user', () => {
	it('applies when used, or waits for a click', () => {
		expect(getSelfAppliesOptions().map(({ value }) => value)).toEqual(['used', 'click']);
	});
});

describe('the Use an Item step editor', () => {
	it('is offered at the root only, as Use an Item', () => {
		expect(getNodeOptions(null).find(({ value }) => value === 'useItem')?.label).toBe(
			'Use an Item',
		);
		expect(values({ type: 'damage' })).not.toContain('useItem');
		expect(values({ type: 'savingThrow' })).not.toContain('useItem');
	});

	it('offers when the item is used, and what the use is free of', () => {
		expect(getUseItemWhen().map(({ label }) => label)).toEqual([
			'Before the card',
			'Button on the card',
		]);
		expect(getUseItemFreeOf()).toEqual([
			{ value: 'action', label: 'Action' },
			{ value: 'uses', label: 'Use limits' },
			{ value: 'mana', label: 'Mana' },
		]);
	});

	describe('takes a dropped item', () => {
		const beast = {
			uuid: 'Item.beast',
			name: 'Beast of the Pack',
			img: 'beast.webp',
			system: { identifier: 'beast' },
		};
		const drop = (uuid: string) =>
			({
				dataTransfer: { getData: () => JSON.stringify({ type: 'Item', uuid }) },
				preventDefault: vi.fn(),
				stopPropagation: vi.fn(),
			}) as unknown as DragEvent;

		beforeEach(() => {
			vi.stubGlobal(
				'fromUuid',
				vi.fn(async (uuid: string) =>
					uuid === beast.uuid
						? beast
						: uuid === 'Item.plain'
							? { ...beast, uuid, system: {} }
							: null,
				),
			);
			vi.mocked(ui.notifications!.warn).mockClear();
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		it('by its identifier, once', async () => {
			const items = await itemsAfterDrop([], drop(beast.uuid));

			expect(items).toEqual([
				{ identifier: 'beast', name: 'Beast of the Pack', img: 'beast.webp', uuid: 'Item.beast' },
			]);
			expect(await itemsAfterDrop(items ?? [], drop(beast.uuid))).toBeNull();
		});

		it('and refuses one with no identifier, with the reason', async () => {
			expect(await itemsAfterDrop([], drop('Item.plain'))).toBeNull();

			expect(vi.mocked(ui.notifications!.warn).mock.calls[0]?.[0]).toBe(
				'Beast of the Pack has no identifier, so a step cannot find it on the creature.',
			);
		});
	});
});

describe('the damage type of a damage step', () => {
	it('offers No type first, then each damage type', () => {
		const choices = damageTypeChoices();
		expect(choices[0]).toEqual({ value: '', label: 'No type' });
		expect(choices.slice(1).map(({ value }) => value)).toEqual(
			Object.keys(CONFIG.NIMBLE.damageTypes),
		);
	});
});

describe('the Who Takes It choice of a Damage Outcome step', () => {
	it('is the targets or the creature that uses this', () => {
		expect(getDamageOutcomeRecipients()).toEqual([
			{ value: 'targets', label: 'The targets' },
			{ value: 'self', label: 'The creature that uses this' },
		]);
	});

	it('shows under a damage step, and not under a save', () => {
		expect(hasWhoTakesIt({ type: 'damage' })).toBe(true);
		expect(hasWhoTakesIt({ type: 'savingThrow' })).toBe(false);
		expect(hasWhoTakesIt(null)).toBe(false);
	});
});

describe('the Move step editor', () => {
	it('has Teleport as a kind, after the two kinds of today', () => {
		expect(getMoveKinds().map(({ label }) => label)).toEqual([
			'Move for free',
			'Forced Movement',
			'Teleport',
		]);
	});

	it('shows the sight setting for a teleport, and hides difficult terrain', () => {
		expect(moveStepFields({ kind: 'teleport' })).toMatchObject({
			ignoreDifficultTerrain: false,
			sightOnly: true,
		});
	});

	it('ticks "up to" for a new move for free and teleport, as the card words them, and not for a push', () => {
		expect(moveStepFields({ kind: 'teleport' }).upTo).toBe(true);
		expect(moveStepFields({ kind: 'free' }).upTo).toBe(true);
		expect(moveStepFields({ kind: 'forced' }).upTo).toBe(false);
		expect(moveStepFields({ kind: 'teleport', upTo: false }).upTo).toBe(false);
	});

	it('shows difficult terrain for the other kinds, and no sight setting', () => {
		for (const kind of ['free', 'forced'] as const) {
			expect(moveStepFields({ kind })).toMatchObject({
				ignoreDifficultTerrain: true,
				sightOnly: false,
			});
		}
	});
});

describe('the Who Moves choice of a Move step', () => {
	const labels = (context?: string | null) => getMoveRecipients(context).map(({ label }) => label);

	it('moves each creature that fails, under On Failed Save only', () => {
		expect(labels('failedSave')).toEqual([
			'The creature that uses this',
			'The targets',
			'Each creature that fails',
		]);
		expect(getMoveRecipients('failedSave').at(-1)?.value).toBe('savers');
		expect(labels('passedSave')).toEqual(['The creature that uses this', 'The targets']);
		expect(labels(null)).toEqual(['The creature that uses this', 'The targets']);
	});
});

describe('the Roll choice of a Save step', () => {
	it('is Normal, Advantage or Disadvantage', () => {
		expect(getSaveRollModes()).toEqual([
			{ value: 0, label: 'Normal' },
			{ value: 1, label: 'Advantage' },
			{ value: -1, label: 'Disadvantage' },
		]);
	});
});
