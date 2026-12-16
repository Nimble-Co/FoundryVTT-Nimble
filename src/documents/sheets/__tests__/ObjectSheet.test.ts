import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setUserIsGm, unidentifiedRing } from '../../../../tests/fixtures/unidentifiedObject.ts';
import ObjectSheet from '../ObjectSheet.svelte.ts';

const base = foundry.applications.sheets.ItemSheetV2.prototype as object;
let ring = unidentifiedRing();

const original = Object.getOwnPropertyDescriptors(base);

beforeEach(() => {
	ring = unidentifiedRing();
	Object.defineProperties(base, {
		item: { configurable: true, get: () => ring },
		title: { configurable: true, get: () => `Object: ${ring.name}` },
	});
});

afterEach(() => {
	for (const key of ['item', 'title'] as const) {
		if (original[key]) Object.defineProperty(base, key, original[key]);
		else delete (base as Record<string, unknown>)[key];
	}
});

describe('ObjectSheet title', () => {
	it('names an unidentified object to a player by its unidentified name', () => {
		setUserIsGm(false);

		expect(new ObjectSheet({}).title).toBe('Object: Plain Ring');
	});

	it('keeps the title of an unnamed object whole', () => {
		setUserIsGm(false);
		ring.name = '';

		expect(new ObjectSheet({}).title).toBe('Object: ');
	});
});
