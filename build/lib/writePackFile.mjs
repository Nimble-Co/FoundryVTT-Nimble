import fs from 'node:fs';

/** The text of a pack file: JSON indented with tabs, with no final newline. */
export function packFileText(source) {
	return JSON.stringify(source, null, '\t');
}

/** A final newline is not a difference. */
function holdsText(file, text) {
	return fs.readFileSync(file, 'utf-8').trimEnd() === text;
}

/** A pack file has no final newline. When that is the only difference, the file stays as it is. */
export function writePackFile(file, source) {
	const text = packFileText(source);
	if (holdsText(file, text)) return false;
	fs.writeFileSync(file, text, { encoding: 'utf-8' });
	return true;
}

/**
 * The files whose text is not the pack file text of their data. Each of them is written again in
 * that format, or with `check`, none is.
 */
export function formatPackFiles(files, { check = false } = {}) {
	const unformatted = [];
	for (const file of files) {
		const text = packFileText(JSON.parse(fs.readFileSync(file, 'utf-8')));
		if (holdsText(file, text)) continue;
		unformatted.push(file);
		if (!check) fs.writeFileSync(file, text, { encoding: 'utf-8' });
	}
	return unformatted;
}
