import { describe, expect, it } from 'vitest';
import { mayTransferItem, planItemTransfer, type TransferItem } from '../planItemTransfer.ts';

function object(id: string, system: Record<string, unknown> = {}, name = id): TransferItem {
	return { _id: id, name, type: 'object', system };
}

const refuseNewId = () => {
	throw new Error('new id');
};

describe('planItemTransfer', () => {
	it('moves an object whole, unequipped and loose, and keeps its id', () => {
		const source = [object('sword', { equipped: true, containerId: 'pack', quantity: 1 }, 'Sword')];

		const plan = planItemTransfer(source, [], { itemId: 'sword', quantity: 1 }, refuseNewId);

		expect(plan).toMatchObject({
			removeIds: ['sword'],
			sourceQuantity: null,
			merge: null,
			name: 'Sword',
			moved: 1,
		});
		expect(plan?.add).toEqual([
			object('sword', { equipped: false, containerId: '', quantity: 1 }, 'Sword'),
		]);
	});

	it('names an unidentified object by its unidentified name, for the chat message', () => {
		const ring = object(
			'ring',
			{ identified: false, unidentifiedName: 'Plain Ring' },
			'Ring of Flight',
		);

		const plan = planItemTransfer([ring], [], { itemId: 'ring', quantity: 1 }, refuseNewId);

		expect(plan?.name).toBe('Plain Ring');
	});

	it('splits a stack onto a new id and leaves the remainder', () => {
		const source = [
			object('torch', { quantity: 5, equipped: true, objectSizeType: 'stackable' }, 'Torch'),
		];
		let issued = 0;

		const plan = planItemTransfer(source, [], { itemId: 'torch', quantity: 2 }, () => {
			issued += 1;
			return 'torch-moved';
		});

		expect(issued).toBe(1);
		expect(plan?.removeIds).toEqual([]);
		expect(plan?.sourceQuantity).toEqual({ id: 'torch', quantity: 3 });
		expect(plan?.add[0]).toMatchObject({
			_id: 'torch-moved',
			system: { quantity: 2, equipped: false, containerId: '' },
		});
	});

	it('moves a container with its contents, and only the container comes out loose', () => {
		const source = [
			object(
				'pack',
				{ container: { enabled: true }, equipped: true, containerId: 'chest' },
				'Pack',
			),
			object('rope', { containerId: 'pack', equipped: true }, 'Rope'),
			object('gem', { containerId: 'other' }, 'Gem'),
		];

		const plan = planItemTransfer(source, [], { itemId: 'pack', quantity: 1 }, refuseNewId);

		expect(plan?.removeIds).toEqual(['pack', 'rope']);
		expect(plan?.add.map((item) => item._id)).toEqual(['pack', 'rope']);
		expect(plan?.add[0]?.system).toMatchObject({ equipped: false, containerId: '' });
		expect(plan?.add[1]?.system).toMatchObject({ equipped: false, containerId: 'pack' });
	});

	it('joins a loose stack of the same name and ignores a stack inside a container', () => {
		const source = [object('torch', { quantity: 2, objectSizeType: 'smallSized' }, 'Torch')];
		const destination = [
			object('stored', { quantity: 4, objectSizeType: 'smallSized', containerId: 'pack' }, 'Torch'),
			object('loose', { quantity: 1, objectSizeType: 'stackable', containerId: '' }, 'Torch'),
		];

		const plan = planItemTransfer(
			source,
			destination,
			{ itemId: 'torch', quantity: 2 },
			refuseNewId,
		);

		expect(plan?.add).toEqual([]);
		expect(plan?.merge).toEqual({ id: 'loose', add: 2 });
		expect(plan?.removeIds).toEqual(['torch']);
	});

	it('does not join a stack of a Form, so the moved count stays after the Form ends', () => {
		const source = [object('torch', { quantity: 2, objectSizeType: 'smallSized' }, 'Torch')];
		const destination = [
			{
				...object('formTorch', { quantity: 1, objectSizeType: 'smallSized' }, 'Torch'),
				flags: { nimble: { form: 'owlForm' } },
			},
		];

		const plan = planItemTransfer(
			source,
			destination,
			{ itemId: 'torch', quantity: 2 },
			refuseNewId,
		);

		expect(plan?.merge).toBeNull();
		expect(plan?.add.map((item) => item._id)).toEqual(['torch']);
	});

	it('moves a part of a Form, and its contents, as normal items', () => {
		const actorTransformPart = { flags: { nimble: { form: 'owlForm', other: 1 } } };
		const source = [
			{ ...object('pouch', { container: { enabled: true } }, 'Pouch'), ...actorTransformPart },
			{ ...object('gem', { containerId: 'pouch' }, 'Gem'), ...actorTransformPart },
		];

		const plan = planItemTransfer(source, [], { itemId: 'pouch', quantity: 1 }, refuseNewId);

		expect(plan?.add.map((item) => item.flags)).toEqual([
			{ nimble: { other: 1 } },
			{ nimble: { other: 1 } },
		]);
	});

	it('does not merge a stack into a container of the same name', () => {
		const source = [object('torch', { quantity: 2, objectSizeType: 'smallSized' }, 'Torch')];
		const destination = [
			object(
				'pack',
				{
					quantity: 1,
					objectSizeType: 'smallSized',
					container: { enabled: true },
					containerId: '',
				},
				'Torch',
			),
		];

		const plan = planItemTransfer(
			source,
			destination,
			{ itemId: 'torch', quantity: 2 },
			refuseNewId,
		);

		expect(plan?.merge).toBeNull();
		expect(plan?.add).toHaveLength(1);
		expect(plan?.add[0]?._id).toBe('torch');
	});

	it('merges a duplicated stack that already uses this id, and not a size that stays its own row', () => {
		const torch = object('torch', { quantity: 2, objectSizeType: 'stackable' }, 'Torch');
		const copy = object('torch', { quantity: 4, objectSizeType: 'stackable' }, 'Torch');
		const other = object('other', { quantity: 2, objectSizeType: 'medium' }, 'Torch');

		expect(
			planItemTransfer([torch], [copy], { itemId: 'torch', quantity: 2 }, refuseNewId)?.merge,
		).toEqual({ id: 'torch', add: 2 });
		expect(
			planItemTransfer([torch], [other], { itemId: 'torch', quantity: 2 }, refuseNewId)?.add,
		).toHaveLength(1);
	});

	it('splits a slot-sized count and does not merge it into the same name', () => {
		const source = [object('rope', { quantity: 5, objectSizeType: 'slots' }, 'Rope')];

		const plan = planItemTransfer(
			source,
			[object('other', { quantity: 1, objectSizeType: 'slots' }, 'Rope')],
			{ itemId: 'rope', quantity: 1 },
			() => 'rope-moved',
		);

		expect(plan?.merge).toBeNull();
		expect(plan?.sourceQuantity).toEqual({ id: 'rope', quantity: 4 });
		expect(plan?.removeIds).toEqual([]);
		expect(plan?.moved).toBe(1);
		expect(plan?.add[0]).toMatchObject({ _id: 'rope-moved', system: { quantity: 1 } });
	});

	it('mints a new id when the destination already has it, and points the contents at that id', () => {
		const source = [
			object('pack', { container: { enabled: true } }, 'Pack'),
			object('rope', { containerId: 'pack' }, 'Rope'),
		];
		const destination = [object('pack', {}, 'Other'), object('rope', {}, 'Other rope')];
		let issued = 0;

		const plan = planItemTransfer(source, destination, { itemId: 'pack', quantity: 1 }, () => {
			issued += 1;
			return `new-${issued}`;
		});

		expect(plan?.add.map((item) => item._id)).toEqual(['new-1', 'new-2']);
		expect(plan?.add[1]?.system?.containerId).toBe('new-1');
	});

	it('turns the rules off when an equipped object moves, and leaves a missing rules list alone', () => {
		const armed = [
			object('sword', { equipped: true, rules: [{ key: 'damage', disabled: false }] }, 'Sword'),
		];
		const plain = [object('sword', { equipped: true }, 'Sword')];

		expect(
			planItemTransfer(armed, [], { itemId: 'sword', quantity: 1 }, refuseNewId)?.add[0]?.system
				?.rules,
		).toEqual([{ key: 'damage', disabled: true }]);
		expect(
			planItemTransfer(plain, [], { itemId: 'sword', quantity: 1 }, refuseNewId)?.add[0]?.system,
		).not.toHaveProperty('rules');
	});

	it('takes a stored object out of its container', () => {
		const source = [object('rope', { containerId: 'pack' }, 'Rope')];

		const plan = planItemTransfer(source, [], { itemId: 'rope', quantity: 1 }, refuseNewId);

		expect(plan?.add[0]?.system?.containerId).toBe('');
		expect(plan?.removeIds).toEqual(['rope']);
	});

	it('moves the whole stack when the count is larger than the stack, and floors the count', () => {
		const source = [object('torch', { quantity: 3, objectSizeType: 'stackable' }, 'Torch')];

		expect(planItemTransfer(source, [], { itemId: 'torch', quantity: 9 }, refuseNewId)?.moved).toBe(
			3,
		);
		expect(
			planItemTransfer(source, [], { itemId: 'torch', quantity: 2.9 }, () => 'part')?.moved,
		).toBe(2);
	});

	it('treats a missing quantity as one, and refuses a stored zero', () => {
		const missing = [object('torch', { objectSizeType: 'stackable' }, 'Torch')];
		expect(
			planItemTransfer(missing, [], { itemId: 'torch', quantity: 1 }, refuseNewId)?.moved,
		).toBe(1);

		const zero = [object('torch', { quantity: 0, objectSizeType: 'stackable' }, 'Torch')];
		expect(planItemTransfer(zero, [], { itemId: 'torch', quantity: 1 }, refuseNewId)).toBeNull();

		const bag = [object('pack', { quantity: 0, container: { enabled: true } }, 'Pack')];
		expect(planItemTransfer(bag, [], { itemId: 'pack', quantity: 1 }, refuseNewId)).toBeNull();
		const sword = [object('sword', { quantity: 0, objectSizeType: 'slots' }, 'Sword')];
		expect(planItemTransfer(sword, [], { itemId: 'sword', quantity: 1 }, refuseNewId)).toBeNull();
	});

	it('refuses a missing item, a non-object, and a count below 1', () => {
		const source = [
			object('torch', { quantity: 2 }, 'Torch'),
			{ _id: 'rage', type: 'feature', name: 'Rage' },
		];

		expect(
			planItemTransfer(source, [], { itemId: 'missing', quantity: 1 }, refuseNewId),
		).toBeNull();
		expect(planItemTransfer(source, [], { itemId: 'rage', quantity: 1 }, refuseNewId)).toBeNull();
		expect(planItemTransfer(source, [], { itemId: 'torch', quantity: 0 }, refuseNewId)).toBeNull();
		expect(
			planItemTransfer(source, [], { itemId: 'torch', quantity: Number.NaN }, refuseNewId),
		).toBeNull();
	});
});

describe('mayTransferItem', () => {
	const player = {
		isGM: false,
		ownsSource: false,
	};

	it('lets any player move their own objects into the party inventory and back onto a character they own', () => {
		expect(
			mayTransferItem({
				...player,
				source: 'actor',
				destination: 'party',
				ownsSource: true,
			}),
		).toBe(true);
		expect(
			mayTransferItem({
				...player,
				source: 'party',
				destination: 'actor',
			}),
		).toBe(true);
		expect(
			mayTransferItem({
				...player,
				source: 'actor',
				destination: 'party',
			}),
		).toBe(false);
	});

	it('lets any player give an object off a character they own straight to another character', () => {
		expect(
			mayTransferItem({
				...player,
				source: 'actor',
				destination: 'actor',
				ownsSource: true,
			}),
		).toBe(true);
		expect(
			mayTransferItem({
				...player,
				source: 'actor',
				destination: 'actor',
			}),
		).toBe(false);
	});

	it('lets any player give an object out of the party inventory', () => {
		expect(
			mayTransferItem({
				...player,
				source: 'party',
				destination: 'actor',
			}),
		).toBe(true);
	});

	it('lets a GM move anything', () => {
		expect(
			mayTransferItem({
				...player,
				isGM: true,
				source: 'actor',
				destination: 'actor',
			}),
		).toBe(true);
	});
});
