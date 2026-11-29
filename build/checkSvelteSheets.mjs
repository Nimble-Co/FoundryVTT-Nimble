// svelte-check follows imports into the old sheet code, which does not pass it (and where it and tsc
// disagree). This check reports and fails only on the files of the new actor sheets and Storybook.
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCOPE = /^"(src\/view\/actorSheets\/|storybook\/)/;

// svelte-check exits without flushing a pipe, which can cut its output short. A file gets all of it.
const tempDir = mkdtempSync(join(tmpdir(), 'svelte-check-'));
const outputPath = join(tempDir, 'output.txt');
const outputFile = openSync(outputPath, 'a');

const run = spawnSync(
	'svelte-check',
	['--tsconfig', './tsconfig.actorSheets.json', '--output', 'machine', '--fail-on-warnings'],
	{ shell: process.platform === 'win32', stdio: ['ignore', outputFile, outputFile] },
);
closeSync(outputFile);
const output = readFileSync(outputPath, 'utf8');
rmSync(tempDir, { recursive: true });
if (run.error) throw run.error;

const lines = output.split('\n');
const found = lines
	.map((line) => line.split(' '))
	.filter(([, level, file]) => (level === 'ERROR' || level === 'WARNING') && SCOPE.test(file ?? ''))
	.map((parts) => parts.slice(1).join(' '));

if (!lines.some((line) => line.includes(' COMPLETED '))) {
	console.error(output);
	console.error('svelte-check did not complete.');
	process.exit(1);
}
for (const diagnostic of found) console.error(diagnostic);
console.log(`svelte-check: ${found.length} problems in src/view/actorSheets and storybook.`);
process.exit(found.length ? 1 : 0);
