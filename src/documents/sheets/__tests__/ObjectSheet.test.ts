import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ObjectSheet from '../ObjectSheet.svelte.ts';

const user = game.user as unknown as { isGM?: boolean };
const base = foundry.applications.sheets.ItemSheetV2.prototype as object;
const ring = {
	name: 'Ring of Flight',
	type: 'object',
	system: { identified: false, unidentifiedName: 'Plain Ring' },
};

beforeEach(() => {
	Object.defineProperties(base, {
		item: { configurable: true, get: () => ring },
		title: { configurable: true, get: () => `Object: ${ring.name}` },
	});
});

afterEach(() => {
	delete (base as { item?: unknown }).item;
	delete (base as { title?: unknown }).title;
	delete user.isGM;
});

describe('ObjectSheet title', () => {
	it('names an unidentified object to a player by its unidentified name', () => {
		user.isGM = false;

		expect(new ObjectSheet({}).title).toBe('Object: Plain Ring');
	});

	it('names it to the GM by its real name', () => {
		user.isGM = true;

		expect(new ObjectSheet({}).title).toBe('Object: Ring of Flight');
	});
});
