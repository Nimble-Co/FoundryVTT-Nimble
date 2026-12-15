import { describe, expect, it } from 'vitest';
import { onlyCostOptionsOfNamedGrant } from '../featureGrantLinks.js';

const DRAGONFORM = 'Compendium.nimble.nimble-spells.Item.dragonform';

const grant = { type: 'grantSpells', id: 'grant', mode: 'auto', uuids: [DRAGONFORM] };
const wounds = { type: 'useOption', replacesSpellCost: true, onlyCostOfGrantedSpells: true };
const plainSpend = { type: 'useOption', replacesSpellCost: true, onlyCostOfGrantedSpells: false };

function feature(
	id: string,
	type: string,
	rules: Array<Record<string, unknown>>,
	options = [wounds],
) {
	return {
		id,
		type,
		system: { rules },
		rules: new Map(options.map((option, index) => [String(index), option])),
	};
}

describe('onlyCostOptionsOfNamedGrant', () => {
	it('gives the only-cost options of the feature whose grant names the spell', () => {
		const enveloped = feature('enveloped', 'feature', [grant], [wounds, plainSpend]);

		expect(onlyCostOptionsOfNamedGrant([enveloped], DRAGONFORM)).toEqual([wounds]);
	});

	it('gives none for a spell that no feature names', () => {
		const other = feature('other', 'feature', [{ ...grant, uuids: ['Compendium.x.Item.y'] }]);

		expect(onlyCostOptionsOfNamedGrant([other], DRAGONFORM)).toEqual([]);
	});

	it('gives none from an object, which the window does not grant from', () => {
		const wand = feature('wand', 'object', [grant]);

		expect(onlyCostOptionsOfNamedGrant([wand], DRAGONFORM)).toEqual([]);
	});
});
