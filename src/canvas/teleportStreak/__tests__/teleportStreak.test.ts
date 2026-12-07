import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NimbleToken } from '../../../documents/token/token.js';
import { showTeleportStreaks } from '../showTeleportStreaks.js';
import { STREAK_DURATION } from '../streakFrame.js';
import { playTeleportStreak, stopTeleportStreaks, teleportStreakAlpha } from '../teleportStreak.js';

class FakeDisplay {
	parent: FakeContainer | null = null;
	destroyed = false;
	visible = true;
	alpha = 1;
	eventMode = 'auto';
	filters: unknown[] | null = null;
	anchor = { set: () => undefined };
	position = { set: () => undefined };
	scale = { x: 1, y: 1, set: () => undefined };
	width = 0;
	height = 0;
	destroy() {
		this.destroyed = true;
		if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
		this.parent = null;
	}
}

class FakeContainer extends FakeDisplay {
	children: FakeDisplay[] = [];
	addChild<T extends FakeDisplay>(child: T): T {
		this.children.push(child);
		child.parent = this;
		return child;
	}
	override destroy() {
		for (const child of [...this.children]) child.destroy();
		super.destroy();
	}
}

class FakeSprite extends FakeDisplay {
	tint = 0xffffff;
	constructor(readonly texture: { src: string }) {
		super();
	}
}

class FakeTexture {
	constructor(readonly src: string) {}
	static from(src: string) {
		return new FakeTexture(src);
	}
}

const generators: FakeGenerator[] = [];

class FakeGenerator {
	bursts = 0;
	single = 0;
	stopped = false;
	constructor(readonly config: Record<string, unknown>) {
		generators.push(this);
	}
	start() {}
	stop({ hard = false } = {}) {
		this.stopped = hard;
	}
	spawnParticles(count: number) {
		this.bursts += count;
		return count;
	}
	spawnParticle() {
		this.single++;
		return { rotation: 0 };
	}
}

const ticker = {
	deltaMS: 1000 / 60,
	callbacks: new Set<() => void>(),
	add(callback: () => void) {
		this.callbacks.add(callback);
	},
	remove(callback: () => void) {
		this.callbacks.delete(callback);
	},
	run(ms: number) {
		for (let at = 0; at < ms; at += this.deltaMS)
			for (const callback of [...this.callbacks]) callback();
	},
};

const MASK = { mask: 'vision' };
const SCENE = { id: 'scene' };
/** Players with token vision see only the points left of this x; null sees all. */
let visibleUpTo: number | null = null;
let canvasInterface: FakeContainer;

function token(id = 'token-1') {
	return {
		document: { id },
		w: 100,
		mesh: { texture: { src: 'tokens/hero.webp' }, width: 100, height: 100 },
		renderFlags: { set: vi.fn() },
	};
}

const PATH = [
	{ x: 50, y: 50 },
	{ x: 650, y: 250 },
];

function play(target = token(), overrides: Partial<Parameters<typeof playTeleportStreak>[0]> = {}) {
	playTeleportStreak({
		token: target as never,
		path: PATH,
		color: 0xff0000,
		fadeToken: true,
		...overrides,
	});
	return target;
}

beforeEach(() => {
	generators.length = 0;
	ticker.callbacks.clear();
	canvasInterface = new FakeContainer();
	vi.stubGlobal('PIXI', {
		Container: FakeContainer,
		Sprite: FakeSprite,
		Texture: FakeTexture,
	});
	const real = (globalThis as { foundry?: { canvas?: object } }).foundry;
	vi.stubGlobal('foundry', {
		...real,
		canvas: {
			...real?.canvas,
			getTexture: () => undefined,
			animation: { ParticleGenerator: FakeGenerator },
			rendering: { filters: { VisionMaskFilter: { create: () => MASK } } },
		},
	});
	vi.stubGlobal('canvas', {
		ready: true,
		scene: SCENE,
		grid: { size: 100 },
		visibility: {
			tokenVision: true,
			testVisibility: (point: { x: number }) => visibleUpTo === null || point.x <= visibleUpTo,
		},
		interface: canvasInterface,
		app: { ticker },
		photosensitiveMode: false,
	});
	visibleUpTo = null;
	(game as { user: unknown }).user = { isGM: false };
});

afterEach(() => {
	stopTeleportStreaks();
	vi.unstubAllGlobals();
});

describe('playTeleportStreak', () => {
	it('draws above the map, clipped to what a player can see', () => {
		play();
		expect(canvasInterface.children).toHaveLength(1);
		expect(canvasInterface.children[0].filters).toEqual([MASK]);
	});

	it('is not clipped for the GM', () => {
		(game as { user: unknown }).user = { isGM: true };
		play();
		expect(canvasInterface.children[0].filters).toBeNull();
	});

	it('bursts at both ends in the colour of the user, and draws sparks along the way', () => {
		play();
		ticker.run(STREAK_DURATION / 2);
		expect(generators.filter((generator) => generator.bursts > 0).length).toBeGreaterThanOrEqual(2);
		expect(generators.some((generator) => generator.config.tint === 0xff0000)).toBe(true);
		expect(generators.some((generator) => generator.single > 0)).toBe(true);
		expect(generators.every((generator) => generator.config.particleAnchor)).toBe(true);
	});

	it('draws with the textures that come with the system, and a ring where the token lands', () => {
		play();
		ticker.run(STREAK_DURATION / 2);
		const sources = generators.flatMap((generator) => generator.config.textures as string[]);
		expect(sources.length).toBeGreaterThan(0);
		expect(
			sources.every((source) => source.startsWith('systems/nimble/assets/effects/teleport/')),
		).toBe(true);
		const sprites = canvasInterface.children[0] as FakeContainer;
		expect(sprites.children.map((child) => (child as FakeSprite).texture?.src)).toContain(
			'systems/nimble/assets/effects/teleport/ring.png',
		);
	});

	it('has no burst in photosensitive mode, but still draws the sparks along the way', () => {
		(canvas as { photosensitiveMode: boolean }).photosensitiveMode = true;
		play();
		ticker.run(STREAK_DURATION + 100);
		expect(generators.reduce((sum, generator) => sum + generator.bursts, 0)).toBe(0);
		expect(generators.some((generator) => generator.single > 0)).toBe(true);
	});

	it('hides the token until the streak lands, then shows it again', () => {
		const target = play();
		ticker.run(50);
		expect(teleportStreakAlpha(target)).toBe(0);
		expect(target.renderFlags.set).toHaveBeenCalledWith({ refreshState: true });
		ticker.run(STREAK_DURATION);
		expect(teleportStreakAlpha(target)).toBe(1);
	});

	it('leaves the token as it is when the move also walks', () => {
		const target = play(token(), { fadeToken: false });
		ticker.run(50);
		expect(teleportStreakAlpha(target)).toBe(1);
	});

	it('cleans up everything when it ends', () => {
		play();
		ticker.run(STREAK_DURATION + 100);
		expect(canvasInterface.children).toHaveLength(0);
		expect(ticker.callbacks.size).toBe(0);
		expect(generators.length).toBeGreaterThan(0);
		expect(generators.every((generator) => generator.stopped)).toBe(true);
	});
});

describe('stopTeleportStreaks', () => {
	it('cleans up every streak at once, as when the scene changes, and shows the token again', () => {
		const first = play(token('a'));
		play(token('b'));
		ticker.run(100);
		stopTeleportStreaks();
		expect(canvasInterface.children).toHaveLength(0);
		expect(ticker.callbacks.size).toBe(0);
		expect(generators.every((generator) => generator.stopped)).toBe(true);
		expect(teleportStreakAlpha(first)).toBe(1);
	});

	it('cleans up only the streaks of a deleted token', () => {
		play(token('a'));
		const other = play(token('b'));
		ticker.run(100);
		stopTeleportStreaks('a');
		expect(canvasInterface.children).toHaveLength(1);
		expect(teleportStreakAlpha(other)).toBe(0);
	});
});

describe('showTeleportStreaks', () => {
	const PLAYER_COLOR = 0x33aa55;

	function moved(action: string, { hidden = false, isOwner = false, scene = SCENE } = {}) {
		const target = token();
		const document = {
			id: 'token-1',
			parent: scene,
			hidden,
			isOwner,
			object: target,
			getCenterPoint: ({ x, y }: { x: number; y: number }) => ({ x: x + 50, y: y + 50 }),
		};
		const movement = { origin: { x: 0, y: 0 }, passed: { waypoints: [{ x: 600, y: 0, action }] } };
		showTeleportStreaks(
			document as never,
			movement as never,
			{} as never,
			{ color: PLAYER_COLOR } as never,
		);
		ticker.run(STREAK_DURATION / 2);
		return target;
	}

	it('plays a streak in the colour of the user who moved the token, for a blink move', () => {
		moved('blink');
		expect(canvasInterface.children).toHaveLength(1);
		expect(generators.some((generator) => generator.config.tint === PLAYER_COLOR)).toBe(true);
	});

	it('plays nothing for a displace move or a walk', () => {
		moved('displace');
		moved('walk');
		expect(canvasInterface.children).toHaveLength(0);
	});

	it('shows a hidden token to the GM only', () => {
		moved('blink', { hidden: true });
		expect(canvasInterface.children).toHaveLength(0);
		(game as { user: unknown }).user = { isGM: true };
		moved('blink', { hidden: true });
		expect(canvasInterface.children).toHaveLength(1);
	});

	it('plays for a player who sees one end of the teleport, and not for one who sees neither end', () => {
		visibleUpTo = 100;
		moved('blink');
		expect(canvasInterface.children).toHaveLength(1);
		stopTeleportStreaks();
		visibleUpTo = -1;
		moved('blink');
		expect(canvasInterface.children).toHaveLength(0);
	});

	it('plays for every player on a scene with no token vision, where they see the whole map', () => {
		visibleUpTo = -1;
		(canvas as unknown as { visibility: { tokenVision: boolean } }).visibility.tokenVision = false;
		moved('blink');
		expect(canvasInterface.children).toHaveLength(1);
	});

	it('always plays for the owner of the token', () => {
		visibleUpTo = -1;
		moved('blink', { isOwner: true });
		expect(canvasInterface.children).toHaveLength(1);
	});

	it('plays nothing for a move on a scene that is not on the screen', () => {
		moved('blink', { scene: { id: 'other' } });
		expect(canvasInterface.children).toHaveLength(0);
	});
});

describe('a token placeable with a streak', () => {
	const core = Object.getPrototypeOf(NimbleToken.prototype) as { _getTargetAlpha?: () => number };

	afterEach(() => {
		delete core._getTargetAlpha;
	});

	it('is hidden while its streak travels, and keeps its own opacity after it', () => {
		core._getTargetAlpha = () => 0.8;
		const placeable = Object.assign(
			new (NimbleToken as unknown as new () => object)(),
			token(),
		) as unknown as {
			_getTargetAlpha(): number;
		};
		expect(placeable._getTargetAlpha()).toBe(0.8);
		play(placeable as never);
		ticker.run(50);
		expect(placeable._getTargetAlpha()).toBe(0);
		ticker.run(STREAK_DURATION);
		expect(placeable._getTargetAlpha()).toBe(0.8);
	});
});
