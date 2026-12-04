import type { ArmedMovementOffer, GridOffset } from '#types/movement.js';
import {
	type OutlineGrid,
	type OutlinePoint,
	teleportOutline,
} from '#utils/movement/teleportOutline.js';

export interface OutlinedToken {
	document: TokenDocument & {
		_source: { x: number; y: number; width: number; height: number; elevation?: number };
		getOccupiedGridSpaceOffsets(position?: object): GridOffset[];
	};
	center: OutlinePoint;
}

interface SightPolygon {
	contains(x: number, y: number): boolean;
	points: number[];
}

interface PolygonBackend {
	create(origin: object, config: object): SightPolygon;
}

const RIM = 0x000000;

/** The area the creature can see from its start, out to `radius` when it is set. */
function sightFrom(token: OutlinedToken, radius?: number): SightPolygon | null {
	const backend = (CONFIG.Canvas as unknown as { polygonBackends?: { sight?: PolygonBackend } })
		.polygonBackends?.sight;
	if (!backend) return null;
	const origin = { ...token.center, elevation: token.document._source.elevation ?? 0 };
	return backend.create(origin, { type: 'sight', ...(radius ? { radius } : {}) });
}

function userColor(): number {
	const color = game.user?.color as unknown as { valueOf(): number } | string | undefined;
	if (typeof color === 'string') return Number.parseInt(color.replace('#', ''), 16) || 0xffffff;
	return color ? Number(color.valueOf()) : 0xffffff;
}

/**
 * The outline of the spaces an offered teleport reaches, drawn while its token is dragged. It is a
 * local drawing: only the user who drags sees it, and no one else's screen changes.
 */
export class TeleportRangeOutline {
	#graphics: PIXI.Graphics | null = null;

	show(token: OutlinedToken, offer: Pick<ArmedMovementOffer, 'spaces' | 'sightOnly'>): void {
		this.hide();
		const grid = canvas?.grid as unknown as OutlineGrid | undefined;
		const parent = (canvas?.interface as unknown as { grid?: { highlight?: PIXI.Container } })?.grid
			?.highlight;
		if (!grid || !parent) return;

		const start = token.document._source;
		const sight = offer.sightOnly && !grid.isGridless ? sightFrom(token) : null;
		const outline = teleportOutline({
			grid,
			token: {
				x: start.x,
				y: start.y,
				width: start.width,
				height: start.height,
				spaces: token.document.getOccupiedGridSpaceOffsets(start),
			},
			range: offer.spaces,
			canSee: sight ? (point) => sight.contains(point.x, point.y) : undefined,
		});

		const graphics = new PIXI.Graphics();
		graphics.eventMode = 'none';
		const color = userColor();
		if (outline.kind === 'circle') {
			const area = offer.sightOnly ? sightFrom(token, outline.radius) : null;
			const draw = () =>
				area
					? graphics.drawPolygon(area.points)
					: graphics.drawCircle(outline.x, outline.y, outline.radius);
			graphics.lineStyle({ width: 6, color: RIM, alpha: 0.45 });
			graphics.beginFill(color, 0.08);
			draw();
			graphics.endFill();
			graphics.lineStyle({ width: 3, color, alpha: 0.95 });
			draw();
		} else {
			graphics.lineStyle({ width: 0 });
			graphics.beginFill(color, 0.08);
			for (const space of outline.spaces) {
				graphics.drawPolygon(grid.getVertices(space).flatMap(({ x, y }) => [x, y]));
			}
			graphics.endFill();
			for (const [width, line, alpha] of [
				[6, RIM, 0.45],
				[3, color, 0.95],
			] as const) {
				graphics.lineStyle({ width, color: line, alpha });
				for (const [from, to] of outline.edges) {
					graphics.moveTo(from.x, from.y);
					graphics.lineTo(to.x, to.y);
				}
			}
		}
		this.#graphics = parent.addChild(graphics);
	}

	hide(): void {
		const graphics = this.#graphics;
		this.#graphics = null;
		if (graphics && !graphics.destroyed) graphics.destroy();
	}

	get shown(): boolean {
		return !!this.#graphics && !this.#graphics.destroyed;
	}
}
