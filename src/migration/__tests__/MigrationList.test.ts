import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MigrationList } from '../MigrationList.js';
import * as Migrations from '../migrations/index.js';

const migrationFiles = readdirSync(join(process.cwd(), 'src/migration/migrations'))
	.filter((name) => /^Migration\d+\w*\.ts$/.test(name))
	.map((name) => name.replace(/\.ts$/, ''));

describe('MigrationList', () => {
	it('gives every migration a distinct version', () => {
		const versions = MigrationList.constructAll().map((migration) => migration.version);

		expect(new Set(versions).size).toBe(versions.length);
	});

	it('exports every migration file', () => {
		expect(Object.keys(Migrations).sort()).toEqual(migrationFiles.sort());
	});

	it('numbers the migrations from 1 with no gap', () => {
		const versions = MigrationList.constructAll()
			.map((migration) => migration.version)
			.sort((a, b) => a - b);

		expect(versions).toEqual(versions.map((_, index) => index + 1));
	});
});
