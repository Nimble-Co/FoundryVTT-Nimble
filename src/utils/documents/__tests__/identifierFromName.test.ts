import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { identifierFromName, itemIdentifier } from '../identifierFromName.js';

type SlugifyHost = { slugify(options?: { strict?: boolean }): string };

// Foundry 14 slugify with part of its character table. The setup mock removes letters outside ASCII.
const CHAR_MAP: Record<string, string> = {
	é: 'e',
	è: 'e',
	ß: 'ss',
	Ё: 'Yo',
	ё: 'yo',
	л: 'l',
	к: 'k',
	а: 'a',
};
function foundrySlugify(this: string, { strict = false }: { strict?: boolean } = {}): string {
	let slug = [...this]
		.map((char) => CHAR_MAP[char] ?? char)
		.join('')
		.trim()
		.toLowerCase();
	slug = slug.replace(/[\s-]+/g, '-');
	if (strict) slug = slug.replace(/[^a-zA-Z0-9-]/g, '');
	return slug;
}

const prototype = String.prototype as unknown as SlugifyHost;
let setupSlugify: SlugifyHost['slugify'];

beforeAll(() => {
	setupSlugify = prototype.slugify;
	prototype.slugify = foundrySlugify;
});

afterAll(() => {
	prototype.slugify = setupSlugify;
});

const SYMBOLS = [...'!"#$%()*,./:;<=>?@[\\]^_`{|}~'];

describe('identifierFromName', () => {
	it.each([
		['Tonic +', 'tonic-plus'],
		['Tonic -', 'tonic'],
		['Sword +1', 'sword-plus-1'],
		['+1 Speed', 'plus-1-speed'],
		['C++', 'c-plus-plus'],
		['Rock & Roll', 'rock-and-roll'],
		['Potion (Greater)', 'potion-greater'],
		['Invoker of Chaos', 'invoker-of-chaos'],
		['Half-Orc', 'half-orc'],
		['Bite.', 'bite'],
		['Club/Mace', 'club-mace'],
		['Tonic 20%', 'tonic-20'],
		["Dragon's Breath", 'dragons-breath'],
		['Dragon’s Breath', 'dragons-breath'],
		['Café Crème', 'cafe-creme'],
		['Straße', 'strasse'],
		['Ёлка', 'yolka'],
		['火球', '火球'],
		['🔥 Fire', 'fire'],
		['!!!', ''],
	])('gives %j the Identifier %j', (name, identifier) => {
		expect(identifierFromName(name)).toBe(identifier);
	});

	it.each(SYMBOLS)('separates two words at %j', (symbol) => {
		expect(identifierFromName(`Fire${symbol}Ice`)).toBe('fire-ice');
		expect(identifierFromName(`Tonic ${symbol}`)).toBe('tonic');
	});
});

describe('itemIdentifier', () => {
	it('uses the typed value, else the name', () => {
		expect(itemIdentifier('tonic-plus', 'Tonic +')).toBe('tonic-plus');
		expect(itemIdentifier('  ', 'Tonic +')).toBe('tonic-plus');
		expect(itemIdentifier(undefined, 'Tonic +')).toBe('tonic-plus');
	});
});
