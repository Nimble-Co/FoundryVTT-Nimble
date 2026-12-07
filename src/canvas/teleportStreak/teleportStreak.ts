import { SYSTEM_PATH } from '#system';
import { END_BURST_LIFE, type StreakFrame, streakFrame } from './streakFrame.js';
import { pathLength, pointAlong, type StreakPoint } from './teleportStreakPaths.js';

type ParticleGenerator = foundry.canvas.animation.ParticleGenerator;
type GeneratorConfig = ConstructorParameters<typeof foundry.canvas.animation.ParticleGenerator>[0];

/** The parts of a token that a streak reads and fades. */
export interface StreakToken {
	document: { id: string | null };
	w: number;
	mesh: { texture: PIXI.Texture; width: number; height: number } | null;
	renderFlags: { set(flags: { refreshState: boolean }): void };
}

interface StreakAnimation {
	token: StreakToken;
	container: PIXI.Container;
	generators: ParticleGenerator[];
	tick: () => void;
	tokenAlpha: number;
}

const runs = new Set<StreakAnimation>();

/** White textures from Kenney's Particle Pack (CC0), tinted in the player's colour. */
const TEXTURES = {
	spark: 'spark.png',
	star: 'star.png',
	trace: 'trace.png',
	ring: 'ring.png',
	glow: 'glow.png',
} as const;

type TextureName = keyof typeof TEXTURES;

const texturePath = (name: TextureName) =>
	`${SYSTEM_PATH}/assets/effects/teleport/${TEXTURES[name]}`;

/** Loads the textures, so the first streak on a scene does not wait for them. */
export async function loadTeleportStreakTextures(): Promise<void> {
	await Promise.all(
		(Object.keys(TEXTURES) as TextureName[]).map((name) =>
			foundry.canvas.loadTexture(texturePath(name)),
		),
	);
}

/** The loaded texture, or its path for the particle tool to load. */
function particleTexture(name: TextureName): PIXI.Texture | string {
	const loaded = foundry.canvas.getTexture(texturePath(name));
	return loaded instanceof PIXI.Texture ? loaded : texturePath(name);
}

function spriteTexture(name: TextureName): PIXI.Texture {
	const texture = particleTexture(name);
	return typeof texture === 'string' ? PIXI.Texture.from(texture) : texture;
}

/** Sparks scale with the token, as drawn for a token of 1 space on a grid of 100 px. */
const BASE_SIZE = 100;
const SPARK_SPACING = 2.2;

interface Burst {
	count: number;
	speed: [number, number];
	life: [number, number];
}

const START_BURST: Burst = { count: 90, speed: [50, 260], life: [260, 540] };
const END_BURST: Burst = { count: 120, speed: [80, 380], life: [320, END_BURST_LIFE] };

/**
 * Plays a teleport streak along `path`, in `color`, above the map. A player sees only the parts in
 * their vision. With `fadeToken`, the token shows only when the streak lands.
 */
export function playTeleportStreak({
	token,
	path,
	color,
	fadeToken,
}: {
	token: StreakToken;
	path: StreakPoint[];
	color: number;
	fadeToken: boolean;
}): void {
	const container = new PIXI.Container();
	container.eventMode = 'none';
	if (!game.user?.isGM) {
		container.filters = [foundry.canvas.rendering.filters.VisionMaskFilter.create()];
	}
	canvas!.interface!.addChild(container);

	const ticker = canvas!.app!.ticker;
	const options = { photosensitive: !!canvas!.photosensitiveMode, fadeToken };
	const size = token.w / BASE_SIZE;
	const start = path[0];
	const end = path[path.length - 1];
	const ghost = ghostOf(token, start, container);
	const ring = container.addChild(new PIXI.Sprite(spriteTexture('ring')));
	ring.anchor.set(0.5);
	ring.position.set(end.x, end.y);
	ring.tint = color;
	ring.visible = false;
	let trail: ParticleGenerator | null = null;
	let head = start;
	let previous = -1;
	let now = 0;

	const run: StreakAnimation = {
		token,
		container,
		generators: [],
		tokenAlpha: fadeToken ? 0 : 1,
		tick: () => {},
	};
	const spawn = (config: GeneratorConfig) => {
		const generator = new foundry.canvas.animation.ParticleGenerator({
			mode: 'effect',
			manual: true,
			container,
			textures: [particleTexture('spark'), particleTexture('star')],
			tint: {
				curve: [
					{ time: 0, value: '#ffffff' },
					{ time: 0.3, value: css(lighten(color)) },
					{ time: 1, value: css(color) },
				],
			},
			particleAnchor: { x: 0.5, y: 0.5 },
			alpha: [0.75, 1],
			fade: { in: 0.05, out: 0.5 },
			...config,
		} as GeneratorConfig);
		generator.start();
		run.generators.push(generator);
		return generator;
	};
	const burst = (at: StreakPoint, { count, speed, life }: Burst) => {
		spawn({
			textures: [particleTexture('glow')],
			tint: color,
			lifetime: [life[1] * 0.56, life[1] * 0.7],
			scale: [1.2 * size, 1.8 * size],
			alpha: [0.3, 0.42],
			velocity: { speed: [0, 8 * size], angle: [0, 360] },
			area: { x: at.x, y: at.y, radius: 6 * size },
			fade: { in: 0.12, out: 0.7 },
		} as GeneratorConfig).spawnParticles(4);
		spawn({
			lifetime: life,
			scale: {
				min: 0.1,
				max: 0.3,
				curve: [
					{ time: 0, value: 1 },
					{ time: 1, value: 0.25 },
				],
			},
			velocity: {
				speed: {
					min: speed[0] * size,
					max: speed[1] * size,
					curve: [
						{ time: 0, value: 1 },
						{ time: 1, value: 0.15 },
					],
				},
				angle: [0, 360],
			},
			area: { x: at.x, y: at.y, radius: 38 * size },
		} as GeneratorConfig).spawnParticles(count);
	};
	const drawTrail = (frame: StreakFrame) => {
		if (frame.trail <= 0) return;
		const to = pointAlong(path, frame.trail);
		const dx = to.x - head.x;
		const dy = to.y - head.y;
		const length = Math.hypot(dx, dy);
		if (length === 0) return;
		trail ??= spawn({
			textures: [particleTexture('trace'), particleTexture('spark')],
			lifetime: [200, 600],
			scale: {
				min: 0.12,
				max: 0.34,
				curve: [
					{ time: 0, value: 1 },
					{ time: 1, value: 0.2 },
				],
			},
			velocity: { speed: [0, 30 * size], angle: [0, 360] },
			area: { x: to.x, y: to.y, radius: 4 * size },
		} as GeneratorConfig);
		// The trace texture is upright, so it turns a quarter past the direction of the path.
		const along = Math.atan2(dy, dx) + Math.PI / 2;
		const count = Math.ceil(length / SPARK_SPACING);
		for (let i = 0; i < count; i++) {
			const step = i / count;
			const across = (Math.random() - 0.5) * 16 * size * Math.random();
			const particle = trail.spawnParticle({
				position: {
					x: head.x + dx * step - (dy / length) * across,
					y: head.y + dy * step + (dx / length) * across,
				},
			});
			if (particle) particle.rotation = along;
		}
		head = to;
	};
	const drawRing = (frame: StreakFrame) => {
		ring.visible = !!frame.ring;
		if (!frame.ring) return;
		const diameter = 2 * token.w * (0.3 + 0.85 * frame.ring.grow);
		ring.width = ring.height = diameter;
		ring.alpha = frame.ring.fade;
	};

	run.tick = () => {
		const frame = streakFrame(previous, now, options);
		previous = now;
		now += ticker.deltaMS;
		if (frame.bursts.includes('start')) burst(start, START_BURST);
		if (frame.bursts.includes('end')) burst(end, END_BURST);
		if (ghost) {
			ghost.visible = !!frame.ghost;
			if (frame.ghost) {
				ghost.alpha = frame.ghost.alpha;
				ghost.scale.set(ghost.width === 0 ? 0 : frame.ghost.scale * baseScale(token, ghost));
			}
		}
		drawTrail(frame);
		drawRing(frame);
		if (frame.tokenAlpha !== run.tokenAlpha) {
			run.tokenAlpha = frame.tokenAlpha;
			token.renderFlags.set({ refreshState: true });
		}
		if (frame.done) finish(run);
	};

	runs.add(run);
	if (fadeToken) token.renderFlags.set({ refreshState: true });
	if (pathLength(path) > 0) ticker.add(run.tick);
	run.tick();
}

/** Ends every streak at once, or only those of one token, as when the scene changes or the token goes. */
export function stopTeleportStreaks(tokenId?: string): void {
	for (const run of [...runs]) {
		if (tokenId === undefined || run.token.document.id === tokenId) finish(run);
	}
}

/** How visible a streak leaves its token now: 0 while the streak travels, 1 once it has landed. */
export function teleportStreakAlpha(token: object): number {
	let alpha = 1;
	for (const run of runs) if (run.token === token) alpha = Math.min(alpha, run.tokenAlpha);
	return alpha;
}

function finish(run: StreakAnimation): void {
	if (!runs.delete(run)) return;
	canvas?.app?.ticker.remove(run.tick);
	for (const generator of run.generators) generator.stop({ hard: true });
	run.container.destroy({ children: true });
	if (run.tokenAlpha !== 1) run.token.renderFlags.set({ refreshState: true });
}

function ghostOf(
	token: StreakToken,
	at: StreakPoint,
	container: PIXI.Container,
): PIXI.Sprite | null {
	if (!token.mesh?.texture) return null;
	const ghost = container.addChild(new PIXI.Sprite(token.mesh.texture));
	ghost.anchor.set(0.5);
	ghost.position.set(at.x, at.y);
	return ghost;
}

function baseScale(token: StreakToken, ghost: PIXI.Sprite): number {
	const width = ghost.texture?.width ?? 0;
	return width > 0 ? Math.abs(token.mesh?.width ?? token.w) / width : 1;
}

function lighten(color: number): number {
	const mix = (shift: number) => {
		const channel = (color >> shift) & 0xff;
		return Math.round(channel + (0xff - channel) * 0.6) << shift;
	};
	return mix(16) | mix(8) | mix(0);
}

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
