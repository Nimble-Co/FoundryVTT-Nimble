/* eslint-disable no-console */
import { globSync } from 'glob';
import { formatPackFiles } from './lib/writePackFile.mjs';

// The build writes pack files in this format, so a file in any other format changes on each build.
const args = process.argv.slice(2);
const check = args.includes('--check');
const named = args.filter((arg) => arg !== '--check');
const files = named.length > 0 ? named : globSync('packs/**/*.json');

const unformatted = formatPackFiles(files, { check });
for (const file of unformatted) console.log(`${check ? 'Not formatted' : 'Formatted'}: ${file}`);

if (check && unformatted.length > 0) {
	console.error('Run `pnpm format:packs` and commit the changes.');
	process.exit(1);
}
