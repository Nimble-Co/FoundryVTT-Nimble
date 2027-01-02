import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { Migration129StompyDuration } from '../migrations/Migration129StompyDuration.js';

import { Migration130StompyTurnStart } from '../migrations/Migration130StompyTurnStart.js';

const stompy = () =>
	JSON.parse(
		readFileSync('packs/classFeatures/core/songweaver/a-people-person/stompy.json', 'utf8'),
	);

function originalDuration() {
	return [
		{
			kind: 'time',
			boundary: null,
			clock: null,
			span: null,
			value: 1,
			units: 'rounds',
			who: null,
			event: null,
			effectName: '',
			damageTypes: [],
			predicate: {},
		},
	];
}

it.each([null, 'Compendium.nimble-dev.class-features.Item.sTNB6EgF2FC5KyQZ'])(
	'updates the existing feature and its own cast and timer from %s',
	async (compendiumSource) => {
		const item = stompy();
		item._stats.compendiumSource = compendiumSource;
		const rule = item.system.rules.at(-1);
		const expected = structuredClone(rule.endConditions);
		const description = item.system.description;
		item.system.description = description.replace(
			' In combat, he leaves at the start of your next turn.',
			'',
		);
		rule.endConditions = originalDuration();
		const cast = {
			id: 'cast',
			summonIdentifier: 'stompy',
			sourceUuid: `Actor.hero.Item.${item._id}`,
			lifetimeEffectId: 'effect',
			endConditions: originalDuration(),
		};
		const other = {
			...cast,
			sourceUuid: 'Actor.hero.Item.other',
			endConditions: originalDuration(),
		};
		const effect = {
			_id: 'effect',
			flags: { [SYSTEM_ID]: { summonLifetime: cast.id } },
			system: { lastsUntil: originalDuration() },
		};
		const parent = { flags: { [SYSTEM_ID]: { activeSummons: [cast, other] } }, effects: [effect] };
		const migration = new Migration129StompyDuration();
		await migration.updateItem(item, parent);
		expect(rule.endConditions[0].boundary).toBe('end');
		const start = new Migration130StompyTurnStart();
		await start.updateItem(item, parent);
		await start.updateItem(item, parent);
		expect(rule.endConditions).toEqual(expected);
		expect(item.system.description).toBe(description);
		expect(cast.endConditions).toEqual(expected);
		expect(effect.system.lastsUntil).toEqual(expected);
		expect(other.endConditions).toEqual(originalDuration());
	},
);

it('preserves custom durations, conditional endings and other sources', async () => {
	const migration = new Migration129StompyDuration();
	for (const change of [{ value: 2 }, { predicate: { all: ['custom'] } }, { units: 'minutes' }]) {
		const item = stompy();
		item.system.rules.at(-1).endConditions = [{ ...originalDuration()[0], ...change }];
		const before = structuredClone(item);
		await migration.updateItem(item);
		expect(item).toEqual(before);
	}
	const custom = stompy();
	custom._stats.compendiumSource = 'Compendium.example.features.Item.other';
	custom.system.rules.at(-1).endConditions = originalDuration();
	await migration.updateItem(custom);
	expect(custom.system.rules.at(-1).endConditions).toEqual(originalDuration());
});

it('keeps custom turn boundaries and conditions on existing summons', async () => {
	const migration = new Migration130StompyTurnStart();
	for (const change of [
		{ clock: 'source' },
		{ span: 'currentTurn' },
		{ value: 2 },
		{ predicate: { all: ['custom'] } },
	]) {
		const item = stompy();
		Object.assign(item.system.rules.at(-1).endConditions[0], { boundary: 'end' }, change);
		const before = structuredClone(item);
		await migration.updateItem(item);
		expect(item).toEqual(before);
	}
});
