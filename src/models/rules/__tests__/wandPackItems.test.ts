import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

type Json = Record<string, any>;

const spellUuid = (id: string) => `Compendium.nimble.nimble-spells.Item.${id}`;

function packItem(path: string): Json {
	return JSON.parse(readFileSync(resolve('packs/magicItems/core', path), 'utf8'));
}

function rulesOfType(item: Json, type: string): Json[] {
	return (item.system.rules as Json[]).filter((rule) => rule.type === type);
}

const WANDS = [
	{ file: 'wands/wand-of-sacrifice.json', charges: '1', spell: 'eVPQKqknnySsIxtp' },
	{ file: 'wands/wand-of-dread-visage.json', charges: '2', spell: 'mdPEulO0vYNyuGIx' },
	{ file: 'wands/wand-of-glacier-strike.json', charges: '1', spell: 'uxf7FdBdcfvY4de0' },
	{ file: 'wands/wand-of-barrier-of-wind.json', charges: '3', spell: 'TFGQ4Ulp8JoT4HpL' },
	{ file: 'wands/wand-of-ride-the-lightning.json', charges: '2', spell: 'OXPmekuZjcR10E7i' },
	{ file: 'wands/wand-of-fly.json', charges: '2', spell: 'DHEl4NDcNMu2ZAj0' },
	{ file: 'wands/wand-of-firestep.json', charges: '3', spell: 'qDWGffncCQ2zMMxJ', actions: 1 },
	{ file: 'wands/elderwyrms-majesty.json', charges: '1', spell: 'Iz0S3otichUrGSfH' },
	{
		file: 'wands/heartwood-splinter-of-the-tree-of-life.json',
		charges: '1',
		spell: 'dHdZrBxIFRFkLvBm',
	},
];

const TEMPLATES = [
	'cantrip',
	'tier-1',
	'tier-2',
	'tier-3',
	'tier-4',
	'tier-5',
	'tier-6',
	'tier-7',
	'tier-8',
	'tier-9',
].map((tier) => `wandTemplates/wand-${tier}.json`);

/** A wand: a charge pool with no recharge, one charge spent on each cast of its spell, and the wand grant. */
function expectWand(
	item: Json,
	{ charges, uuids, actions = null }: { charges: string; uuids: string[]; actions?: number | null },
) {
	const [pool] = rulesOfType(item, 'chargePool');
	expect(pool).toMatchObject({
		label: 'Charges',
		scope: 'item',
		max: charges,
		initial: 'max',
		recoveries: [],
	});
	expect(pool.disabled).toBe(false);

	expect(rulesOfType(item, 'chargeConsumer')).toEqual([
		expect.objectContaining({
			poolIdentifier: pool.identifier,
			poolScope: 'item',
			costMode: 'fixed',
			cost: '1',
			spentOn: 'grantedSpells',
			disabled: false,
		}),
	]);

	expect(rulesOfType(item, 'grantSpells')).toEqual([
		expect.objectContaining({
			mode: 'auto',
			uuids,
			mana: 'none',
			unlockedTier: 'ignore',
			wandCheck: true,
			castTier: null,
			disabled: false,
		}),
	]);
	expect(rulesOfType(item, 'grantSpells')[0].castActions ?? null).toBe(actions);
}

describe('the wand pack items', () => {
	it.each(WANDS)('$file grants its spell, with its printed charges and actions', (wand) => {
		const { file, charges, spell } = wand;
		const actions = 'actions' in wand ? wand.actions : null;
		expectWand(packItem(file), { charges, uuids: [spellUuid(spell)], actions });
	});

	it('each wand has a pool of its own', () => {
		const identifiers = [...WANDS.map(({ file }) => file), ...TEMPLATES].map(
			(file) => rulesOfType(packItem(file), 'chargePool')[0].identifier,
		);
		expect(new Set(identifiers).size).toBe(identifiers.length);
	});

	it.each(TEMPLATES)(
		'%s has the charges and the wand check, and the GM picks the spell',
		(file) => {
			expectWand(packItem(file), { charges: '1', uuids: [] });
		},
	);

	it('Hex Hand grants Gravecraft, with no charges and no wand check', () => {
		const item = packItem('gmGuide/hex-hand.json');
		expect(item.system.rules).toEqual([
			expect.objectContaining({
				type: 'grantSpells',
				mode: 'auto',
				uuids: [spellUuid('qWi0uWQ0greUm2ti')],
				wandCheck: false,
				disabled: false,
			}),
		]);
	});

	it('Cloak of Lesser Windform stays text only', () => {
		expect(packItem('gmGuide/cloak-of-lesser-windform.json').system.rules).toEqual([]);
	});
});
