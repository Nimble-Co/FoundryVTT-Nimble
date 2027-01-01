import type { TokenPosition } from '#types/movement.js';

/** Where a token stops. A movement animation writes its frames into the document's position. */
export function stopPosition(token: {
	_source?: Partial<TokenPosition>;
}): TokenPosition | undefined {
	const source = token._source;
	if (typeof source?.x !== 'number' || typeof source.y !== 'number') return undefined;
	const position: TokenPosition = { x: source.x, y: source.y };
	for (const key of ['elevation', 'width', 'height'] as const) {
		if (typeof source[key] === 'number') position[key] = source[key];
	}
	return position;
}
