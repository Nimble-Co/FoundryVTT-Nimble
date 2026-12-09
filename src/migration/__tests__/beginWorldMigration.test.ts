import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { prepareWorldMigration } from '../beginWorldMigration.js';

const highestMigrationVersion = Math.max(
	...readdirSync(join(process.cwd(), 'src/migration/migrations'))
		.map((name) => /^Migration(\d+)\w*\.ts$/.exec(name)?.[1])
		.filter((digits): digits is string => digits !== undefined)
		.map(Number),
);

function emptyWorldAt(version: number): Map<string, unknown> {
	const stored = new Map<string, unknown>([['worldSchemaVersion', version]]);
	vi.stubGlobal('game', {
		...game,
		settings: {
			get: (_scope: string, key: string) => stored.get(key) ?? null,
			set: async (_scope: string, key: string, value: unknown) => {
				stored.set(key, value);
			},
		},
		system: { version: 'test' },
		actors: [],
		items: [],
		scenes: [],
		messages: [],
		packs: [],
		data: { actors: [], items: [], messages: [] },
	});
	return stored;
}

describe('prepareWorldMigration', () => {
	it('leaves a world at the highest migration version as it is', async () => {
		emptyWorldAt(highestMigrationVersion);

		const migration = await prepareWorldMigration();

		expect(migration.runner).toBeNull();
	});

	it('migrates a world one version behind up to the highest migration version', async () => {
		emptyWorldAt(highestMigrationVersion - 1);

		const migration = await prepareWorldMigration();

		expect(migration.runner?.migrations.map((step) => step.version)).toEqual([
			highestMigrationVersion,
		]);
	});

	it('migrates a new world through every migration', async () => {
		emptyWorldAt(0);

		const migration = await prepareWorldMigration();
		const versions = migration.runner?.migrations.map((step) => step.version) ?? [];

		expect(versions).toHaveLength(highestMigrationVersion);
		expect(versions.at(-1)).toBe(highestMigrationVersion);
	});

	it('stamps a new world and its report at the highest migration version', async () => {
		const stored = emptyWorldAt(0);

		const report = await (await prepareWorldMigration()).start();

		expect(stored.get('worldSchemaVersion')).toBe(highestMigrationVersion);
		expect(report?.toSchema).toBe(highestMigrationVersion);
	});

	it('continues a stopped run that was going to the highest migration version', async () => {
		const stored = emptyWorldAt(highestMigrationVersion - 1);
		stored.set('migrationRun', {
			toSchema: highestMigrationVersion,
			excluded: [],
			startedAt: '2026-12-08T00:00:00.000Z',
		});

		const migration = await prepareWorldMigration();

		expect(migration.stoppedRun?.toSchema).toBe(highestMigrationVersion);
	});
});
