import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Migration127SummonCommands } from '../migrations/Migration127SummonCommands.js';

it.each(['shadow-magus', 'shadow-rush', 'swarming-shadows'])(
	'upgrades %s once, preserving the other rules',
	async (name) => {
		const source = JSON.parse(
			readFileSync(
				`packs/classFeatures/core/shadowmancer/greater-invocations/${name}.json`,
				'utf8',
			),
		);
		const expected = structuredClone(source.system.rules);
		source.system.rules.pop();
		source.name = 'Translated';
		source._stats.compendiumSource = `Compendium.nimble-dev.class-features.Item.${source._id}`;
		expected.at(-1).label = source.name;
		const migration = new Migration127SummonCommands();
		await migration.updateItem(source);
		await migration.updateItem(source);
		expect(source.system.rules).toEqual(expected);
	},
);
