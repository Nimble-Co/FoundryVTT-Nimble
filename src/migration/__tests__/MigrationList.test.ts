import { describe, expect, it } from 'vitest';
import { migrationFiles } from '../../../tests/fixtures/migrationFiles.js';
import { MigrationList } from '../MigrationList.js';
import * as Migrations from '../migrations/index.js';

describe('MigrationList', () => {
	it('exports every migration file', () => {
		const names = migrationFiles().map((file) => file.name);

		expect(Object.keys(Migrations).sort()).toEqual(names.sort());
	});

	it('numbers the migrations from 1 with no gap', () => {
		const versions = MigrationList.constructAll()
			.map((migration) => migration.version)
			.sort((a, b) => a - b);

		expect(versions).toEqual(versions.map((_, index) => index + 1));
	});
});
