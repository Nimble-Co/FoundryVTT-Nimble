import { afterEach, beforeEach, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { EffectNode } from '#types/effectTree.js';
import { getRelevantNodes } from '../../../dataPreparationHelpers/effectTree/getRelevantNodes.js';

/** A card made by a player, whose Effects part shows `node` for the outcomes in `contexts`. */
export function effectCard(
	node: EffectNode,
	{
		flags = {},
		targets = [],
		contexts = [],
	}: { flags?: Record<string, unknown>; targets?: string[]; contexts?: string[] } = {},
) {
	const card = {
		id: 'message-1',
		author: { id: 'player' },
		flags: { [SYSTEM_ID]: flags },
		effectNodes: getRelevantNodes([node], contexts),
		system: { targets, activation: { effects: [node] } },
		update: vi.fn(async () => undefined),
		reactive: null as unknown,
	};
	card.reactive = card;
	return card;
}

/** Runs each test as the player who is not a GM, with `fromUuidSync` reading `lookup`. */
export function asPlayer(lookup: (uuid: string) => unknown): void {
	const g = globalThis as unknown as { game: { user: unknown } };
	let previousUser: unknown;

	beforeEach(() => {
		previousUser = g.game.user;
		g.game.user = { id: 'player', isGM: false };
		vi.stubGlobal('fromUuidSync', vi.fn(lookup));
	});

	afterEach(() => {
		g.game.user = previousUser;
		vi.unstubAllGlobals();
	});
}
