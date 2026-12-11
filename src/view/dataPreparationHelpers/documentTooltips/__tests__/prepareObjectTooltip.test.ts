import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NimbleObjectItem } from '../../../../documents/item/object.js';
import prepareEmbeddedDocumentTooltipDescription from '../prepareEmbeddedDocumentTooltipDescription.js';
import prepareObjectTooltip from '../prepareObjectTooltip.js';

vi.mock('../prepareEmbeddedDocumentTooltipDescription.js', () => ({
	default: vi.fn(async (source: string) => source),
}));
vi.mock('../prepareEmbeddedDocumentTooltipHeader.js', () => ({ default: () => '' }));
vi.mock('../../metaData/prepareObjectMetadata.js', () => ({ default: () => [] }));

const user = (globalThis as unknown as { game: { user: { isGM?: boolean } } }).game.user;

function makeObject(identified: boolean, unidentified = 'A warm sword.') {
	return {
		system: {
			identified,
			objectType: 'misc',
			description: { public: 'A sword of fire.', unidentified, secret: '' },
		},
	} as unknown as NimbleObjectItem;
}

describe('prepareObjectTooltip', () => {
	afterEach(() => {
		delete user.isGM;
		vi.mocked(prepareEmbeddedDocumentTooltipDescription).mockClear();
	});

	it('shows a player the real description of an identified object', async () => {
		user.isGM = false;
		expect(await prepareObjectTooltip(makeObject(true))).toBe('A sword of fire.');
	});

	it('shows a player the unidentified description of an unidentified object', async () => {
		user.isGM = false;
		expect(await prepareObjectTooltip(makeObject(false))).toBe('A warm sword.');
	});

	it('never falls back to the real description when the unidentified one is empty', async () => {
		user.isGM = false;
		expect(await prepareObjectTooltip(makeObject(false, ''))).toBe('No description available.');
	});

	it('shows the GM the real description of an unidentified object', async () => {
		user.isGM = true;
		expect(await prepareObjectTooltip(makeObject(false))).toBe('A sword of fire.');
	});
});
