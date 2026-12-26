import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { KEPT_ITEM_CREATE, KEPT_ITEM_PATH } from '../../../utils/keptItems/keptItemLink.js';
import { NimbleBaseItem } from '../base.svelte.js';

/** The shared `Item` mock has no `_preCreate`, so stand one up for this file. */
const itemPrototype = (globalThis as unknown as { Item: { prototype: Record<string, unknown> } })
	.Item.prototype;

beforeEach(() => {
	itemPrototype._preCreate = vi.fn(async () => true);
});

afterEach(() => {
	delete itemPrototype._preCreate;
});

function keptCopy() {
	return {
		flags: { [SYSTEM_ID]: { keptItem: { item: 'source', rule: 'keep' } } },
		updateSource: vi.fn(),
	};
}

async function create(item: ReturnType<typeof keptCopy>, options: Record<string, unknown>) {
	await (
		NimbleBaseItem.prototype as unknown as {
			_preCreate(data: unknown, options: unknown, user: unknown): Promise<unknown>;
		}
	)._preCreate.call(item, {}, options, {});
}

describe('a Kept Item copied outside its grant', () => {
	it('loses its link, so a drop or a gift is a normal item', async () => {
		const item = keptCopy();

		await create(item, {});

		const [update] = item.updateSource.mock.calls.at(-1) ?? [];
		expect(Object.keys(update ?? {})).toEqual([KEPT_ITEM_PATH]);
	});

	it('keeps its link when the grant makes it', async () => {
		const item = keptCopy();

		await create(item, KEPT_ITEM_CREATE);

		expect(item.updateSource).not.toHaveBeenCalled();
	});
});
