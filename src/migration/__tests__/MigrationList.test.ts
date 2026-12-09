import { describe, expect, it } from 'vitest';
import { MigrationList } from '../MigrationList.js';

describe('MigrationList', () => {
	it('gives every migration a distinct version', () => {
		const versions = MigrationList.constructAll().map((migration) => migration.version);

		expect(new Set(versions).size).toBe(versions.length);
	});
});
