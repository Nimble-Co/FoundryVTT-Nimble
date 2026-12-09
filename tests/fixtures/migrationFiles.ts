import { readdirSync } from 'node:fs';
import { join } from 'node:path';

interface MigrationFile {
	/** The file name without `.ts`, which is also the exported class name. */
	name: string;
	/** The number in the file name. */
	version: number;
}

/** Each `MigrationNNN*.ts` file in `src/migration/migrations`. */
function migrationFiles(): MigrationFile[] {
	return readdirSync(join(process.cwd(), 'src/migration/migrations')).flatMap((file) => {
		const match = /^(Migration(\d+)\w*)\.ts$/.exec(file);
		return match ? [{ name: match[1], version: Number(match[2]) }] : [];
	});
}

export { type MigrationFile, migrationFiles };
