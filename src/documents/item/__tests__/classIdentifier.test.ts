import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NimbleClassItem } from '../class.js';

const itemPrototype = (globalThis as unknown as { Item: { prototype: Record<string, unknown> } })
	.Item.prototype;

beforeEach(() => {
	itemPrototype._preUpdate = vi.fn(async () => undefined);
});

afterEach(() => {
	delete itemPrototype._preUpdate;
});

function ownedClass(name: string, storedIdentifier: string, preparedIdentifier: string) {
	const actor = {
		system: {
			classData: {
				levels: [preparedIdentifier, preparedIdentifier],
				startingClass: preparedIdentifier,
			},
			attributes: { hitDice: { 8: { origin: [preparedIdentifier] } } },
		},
		update: vi.fn(),
	};
	const item = Object.assign(Object.create(NimbleClassItem.prototype), {
		name,
		isEmbedded: true,
		parent: actor,
		_source: { system: { identifier: storedIdentifier } },
		system: { identifier: preparedIdentifier, hitDieSize: 8 },
	}) as NimbleClassItem;

	return { actor, item };
}

async function preUpdate(item: NimbleClassItem, changed: Record<string, unknown>) {
	await item._preUpdate(changed, {} as never, {} as never);
}

describe('NimbleClassItem links on a character', () => {
	it('moves the links to the new name when the Identifier field is blank', async () => {
		const { actor, item } = ownedClass('Warden', '', 'warden');

		await preUpdate(item, { name: 'Oak Warden' });

		expect(actor.update).toHaveBeenCalledWith(
			expect.objectContaining({
				'system.classData.levels': ['oak-warden', 'oak-warden'],
				'system.classData.startingClass': 'oak-warden',
				'system.attributes.hitDice.8.origin': ['oak-warden'],
			}),
		);
	});

	it('keeps the links on a rename when the Identifier field has a value', async () => {
		const { actor, item } = ownedClass('Warden', 'warden', 'warden');

		await preUpdate(item, { name: 'Oak Warden' });

		expect(actor.update).toHaveBeenCalledWith({});
	});

	it('moves the links when the Identifier field changes', async () => {
		const { actor, item } = ownedClass('Warden', '', 'warden');

		await preUpdate(item, { system: { identifier: 'grove-warden' } });

		expect(actor.update).toHaveBeenCalledWith(
			expect.objectContaining({
				'system.classData.levels': ['grove-warden', 'grove-warden'],
				'system.classData.startingClass': 'grove-warden',
			}),
		);
	});

	it('moves the links back to the name when the Identifier field is cleared', async () => {
		const { actor, item } = ownedClass('Warden', 'grove-warden', 'grove-warden');

		await preUpdate(item, { system: { identifier: '' } });

		expect(actor.update).toHaveBeenCalledWith(
			expect.objectContaining({ 'system.classData.levels': ['warden', 'warden'] }),
		);
	});
});
