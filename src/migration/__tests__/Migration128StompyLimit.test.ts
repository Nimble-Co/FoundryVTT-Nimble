import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Migration128StompyLimit } from '../migrations/Migration128StompyLimit.js';

const stompy = () =>
	JSON.parse(
		readFileSync('packs/classFeatures/core/songweaver/a-people-person/stompy.json', 'utf8'),
	);

it.each([null, 'Compendium.nimble-dev.class-features.Item.sTNB6EgF2FC5KyQZ'])(
	'updates the original uncapped Stompy rule on copies from %s',
	async (compendiumSource) => {
		const source = stompy();
		source._stats.compendiumSource = compendiumSource;
		const expected = structuredClone(source.system.rules);
		Object.assign(source.system.rules.at(-1), { maxActive: '', atCap: 'ask' });
		const migration = new Migration128StompyLimit();
		await migration.updateItem(source);
		await migration.updateItem(source);
		expect(source.system.rules).toEqual(expected);
	},
);

it('preserves custom Stompy limits', async () => {
	const source = stompy();
	const rule = source.system.rules.at(-1);
	Object.assign(rule, { maxActive: '3', atCap: 'ask' });
	await new Migration128StompyLimit().updateItem(source);
	expect(rule).toMatchObject({ maxActive: '3', atCap: 'ask' });
});
