import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NimbleBaseItem } from '../base.svelte.js';

const itemPrototype = (globalThis as unknown as { Item: { prototype: Record<string, unknown> } })
	.Item.prototype;

beforeEach(() => {
	itemPrototype.prepareBaseData = vi.fn();
});

afterEach(() => {
	delete itemPrototype.prepareBaseData;
});

function preparedObject(name: string, storedIdentifier: string) {
	const item = Object.assign(Object.create(NimbleBaseItem.prototype), {
		name,
		_source: { system: { identifier: storedIdentifier } },
		system: { identifier: storedIdentifier, rules: [] },
		type: 'object',
	}) as NimbleBaseItem & { system: { identifier: string }; tags: Set<string> };

	item.prepareBaseData();

	return item;
}

describe('NimbleBaseItem identifier', () => {
	it('keeps a typed Identifier on any item type', () => {
		const item = preparedObject('Tonic +', 'tonic-plus');

		expect(item.system.identifier).toBe('tonic-plus');
		expect(item.identifier).toBe('tonic-plus');
		expect([...item.tags]).toContain('identifier:tonic-plus');
	});

	it('makes the Identifier from the name when the field is blank', () => {
		const item = preparedObject('Tonic +', '');

		expect(item.system.identifier).toBe('tonic-plus');
		expect([...item.tags]).toContain('identifier:tonic-plus');
	});

	it('keeps a typed Identifier after a rename', () => {
		const item = preparedObject('Tonic Plus, Greater', 'tonic-plus');

		expect(item.system.identifier).toBe('tonic-plus');
	});
});
