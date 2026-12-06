import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { InlineUseFixture } from '../../../tests/fixtures/inlineUse.js';

const GOBLIN = 'Scene.s.Token.gob';
const OGRE = 'Scene.s.Token.ogre';

const region = { testPoint: () => true };
const placeAoERegion = vi.fn(async (..._args: unknown[]) => region);

// Setup loads these modules through init, so a hoisted vi.mock would miss them.
let placeAoEForMessage: typeof import('../placeAoEForMessage.js').placeAoEForMessage;
let NimbleChatMessage: typeof import('../../documents/chatMessage.js').NimbleChatMessage;
let inlineUseFixture: typeof import('../../../tests/fixtures/inlineUse.js').inlineUseFixture;
let inlineUseOfClass: typeof import('../../../tests/fixtures/nimbleInlineUse.js').inlineUseOfClass;

beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../placeAoERegion.js', () => ({ placeAoERegion }));
	({ placeAoEForMessage } = await import('../placeAoEForMessage.js'));
	({ NimbleChatMessage } = await import('../../documents/chatMessage.js'));
	({ inlineUseFixture } = await import('../../../tests/fixtures/inlineUse.js'));
	({ inlineUseOfClass } = await import('../../../tests/fixtures/nimbleInlineUse.js'));
});

let fixture: InlineUseFixture | undefined;

afterEach(() => {
	fixture?.restore();
	vi.unstubAllGlobals();
});

function areaUse() {
	fixture = inlineUseFixture({
		type: 'spell',
		system: {
			spellName: 'Fireball',
			targets: [GOBLIN],
			activation: {
				acquireTargetsFromTemplate: true,
				template: { shape: 'circle', radius: 2 },
				effects: [],
			},
		},
	});
	return inlineUseOfClass<InstanceType<typeof NimbleChatMessage>>(fixture, NimbleChatMessage);
}

describe('on an Inline Use', () => {
	it('adds the tokens inside the placed area to the targets of the use, on its host card', async () => {
		const ogre = { document: { uuid: OGRE, hidden: false, elevation: 0 }, center: { x: 0, y: 0 } };
		vi.stubGlobal('canvas', { ready: true, scene: {}, tokens: { placeables: [ogre] } });
		vi.stubGlobal('fromUuidSync', () => null);
		const use = areaUse();

		await placeAoEForMessage(use as never);

		expect(placeAoERegion).toHaveBeenCalledWith(expect.objectContaining({ shape: 'circle' }), {
			name: 'Fireball',
		});
		expect(fixture?.stored().system.targets).toEqual([GOBLIN, OGRE]);
	});
});
