import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { stubSchemaFieldRenderGlobals } from '../../../../../tests/fixtures/schemaFieldRender.js';
import RuleCard from '../RuleCard.svelte';

stubSchemaFieldRenderGlobals();

const manager = { updateRule: vi.fn().mockResolvedValue(undefined) };
const SETTINGS = ['castTier', 'mana', 'unlockedTier'];

const grantRule = (fields: Record<string, unknown>) => ({
	id: 'r1',
	type: 'grantSpells',
	mode: 'auto',
	schools: [],
	tiers: [0],
	uuids: [],
	castTier: null,
	mana: 'normal',
	unlockedTier: 'normal',
	...fields,
});

/** The grant settings that the card shows, by their labels. */
function shownSettings(rule: Record<string, unknown>, itemType: string): string[] {
	const { container } = render(RuleCard, {
		rule,
		manager,
		document: { documentName: 'Item', type: itemType } as never,
	});
	const text = container.textContent ?? '';
	return SETTINGS.filter((key) =>
		text.includes(game.i18n.localize(`NIMBLE.rules.grantSpells.${key}.label`)),
	);
}

describe('the grant settings on a Grant Spells rule card', () => {
	it.each(['feature', 'background'])(
		'hides them on a %s rule with no named spells, which gives plain spells',
		(itemType) => {
			expect(shownSettings(grantRule({ schools: ['fire'] }), itemType)).toEqual([]);
		},
	);

	it.each(['feature', 'background'])('shows them on a %s rule that names spells', (itemType) => {
		const rule = grantRule({ uuids: ['Compendium.nimble.nimble-spells.Item.fly'] });
		expect(shownSettings(rule, itemType)).toEqual(SETTINGS);
	});

	it.each(['class', 'subclass', 'object', 'boon'])(
		'shows them on a %s rule in auto mode, which gives Granted Spells',
		(itemType) => {
			expect(shownSettings(grantRule({ schools: ['fire'] }), itemType)).toEqual(SETTINGS);
		},
	);

	it('hides them in a pick mode', () => {
		expect(shownSettings(grantRule({ mode: 'selectSpell' }), 'object')).toEqual([]);
	});
});
