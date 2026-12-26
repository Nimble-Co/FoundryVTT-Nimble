const ID_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** The same id in the review plan and in the run, so the GM can keep a new row out. */
export function stableId(seed: string): string {
	let id = '';
	for (let round = 0; id.length < 16; round += 1) {
		let hash = 0x811c9dc5 ^ round;
		for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
		id += ID_CHARS[(hash >>> 0) % ID_CHARS.length];
	}
	return id;
}
