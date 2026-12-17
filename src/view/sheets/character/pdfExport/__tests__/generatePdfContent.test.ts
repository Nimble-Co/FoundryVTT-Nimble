import { describe, expect, it } from 'vitest';

import type { NimbleCharacter } from '#documents/actor/character.js';
import {
	setUserIsGm,
	unidentifiedRing,
} from '../../../../../../tests/fixtures/unidentifiedObject.ts';
import { generateInitialColumnContentHtml, getSelectableItems } from '../generatePdfContent.ts';

const CONDUIT_OF_SHADOW_DESCRIPTION =
	'<p>Your Patron grants you knowledge of:</p>' +
	'<p>@UUID[Compendium.nimble.nimble-spells.Item.9TNPdOXlCcGgxw6r]{Shadow Blast}</p>' +
	'<p>@UUID[Compendium.nimble.nimble-spells.Item.ho2KADcmQWWTeYR0]{Summon Shadow}</p>';

function createCharacterWithFeature(
	description: string,
	currency = { gp: 0, sp: 0, cp: 0 },
): NimbleCharacter {
	const feature = {
		id: 'conduitOfShadow01',
		type: 'feature',
		name: 'Conduit of Shadow',
		isType: (type: string) => type === 'feature',
		system: {
			description,
			class: 'shadowmancer',
			group: 'shadowmancer-progression',
			subclass: false,
			gainedAtLevel: 1,
			gainedAtLevels: [1],
		},
	};

	return {
		items: [feature],
		classes: {
			shadowmancer: {
				name: 'Shadowmancer',
				identifier: 'shadowmancer',
				system: { groupIdentifiers: ['shadowmancer-progression'] },
			},
		},
		system: { currency },
	} as unknown as NimbleCharacter;
}

function createCharacterWithRing(): NimbleCharacter {
	const ring = { ...unidentifiedRing(), id: 'ring', isType: (type: string) => type === 'object' };

	return {
		items: [ring],
		classes: {},
		system: { currency: { gp: 0, sp: 0, cp: 0 } },
	} as unknown as NimbleCharacter;
}

describe('generateInitialColumnContentHtml', () => {
	it('renders a feature description that links to spells with the spell names', () => {
		const columns = generateInitialColumnContentHtml(
			createCharacterWithFeature(CONDUIT_OF_SHADOW_DESCRIPTION),
		);
		const content = columns.join('');

		expect(content).toContain('Shadow Blast');
		expect(content).toContain('Summon Shadow');
		expect(content).not.toContain('@UUID');
		expect(content).not.toContain('9TNPdOXlCcGgxw6r');
		expect(content).not.toContain('ho2KADcmQWWTeYR0');
	});

	it('renders the coins the character carries', () => {
		const columns = generateInitialColumnContentHtml(
			createCharacterWithFeature('', { gp: 7, sp: 3, cp: 0 }),
		);

		expect(columns.join('\n')).toContain('<strong>Currency:</strong> 7 GP, 3 SP, 0 CP');
	});

	it('gives a player the unidentified name and description of an unidentified object', () => {
		setUserIsGm(false);

		const content = generateInitialColumnContentHtml(createCharacterWithRing()).join('\n');

		expect(content).toContain('<strong>Plain Ring:</strong> A plain band.');
		expect(content).not.toContain('Ring of Flight');
		expect(content).not.toContain('You can fly.');
	});
});

describe('getSelectableItems', () => {
	it('gives a player the unidentified name and description of an unidentified object', () => {
		setUserIsGm(false);

		const ring = getSelectableItems(createCharacterWithRing()).find(
			(item) => item.id === 'inventory-ring',
		);

		expect(ring).toMatchObject({
			label: 'Plain Ring',
			content: '• Plain Ring | A plain band.',
			contentHtml: '• <strong>Plain Ring:</strong> A plain band.',
		});
	});
});
