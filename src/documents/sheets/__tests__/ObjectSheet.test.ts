import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ObjectSheet from '../ObjectSheet.svelte.ts';

const user = game.user as unknown as { isGM?: boolean };
const base = foundry.applications.sheets.ItemSheetV2.prototype as object;
let titleName = 'Ring of Flight';
const ring = {
	name: 'Ring of Flight',
	type: 'object',
	system: { identified: false, unidentifiedName: 'Plain Ring' },
};

const original = Object.getOwnPropertyDescriptors(base);

beforeEach(() => {
	Object.defineProperties(base, {
		item: { configurable: true, get: () => ring },
		title: { configurable: true, get: () => `Object: ${titleName}` },
	});
});

afterEach(() => {
	for (const key of ['item', 'title'] as const) {
		if (original[key]) Object.defineProperty(base, key, original[key]);
		else delete (base as Record<string, unknown>)[key];
	}
	ring.name = 'Ring of Flight';
	titleName = ring.name;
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

	it('keeps the title of an unnamed object whole', () => {
		user.isGM = false;
		ring.name = '';
		titleName = '';

		expect(new ObjectSheet({}).title).toBe('Object: ');
	});
});
