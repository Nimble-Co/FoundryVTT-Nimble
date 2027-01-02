import { canvasDragPan } from '../utils/tokens/canvasInternal.js';

interface PickListeners {
	move: (event: PIXI.FederatedPointerEvent) => void;
	click: (event: Event) => void;
	cancel: (event: Event) => void;
}

export interface PickedSpot {
	x: number;
	y: number;
}

/**
 * Asks the user where a creature goes, one square at a time.
 *
 * Left click places, right click gives up. The preview is the footprint the token will actually
 * take, so a Huge summon shows the four squares it is about to fill rather than a dot.
 *
 * Resolves with the top-left corner the token wants, or null when the user cancelled.
 */
export default function pickTokenSpot(
	widthInSquares = 1,
	heightInSquares = 1,
): Promise<PickedSpot | null> {
	if (!canvas?.ready || !canvas.scene || !canvas.stage) {
		ui.notifications?.warn('NIMBLE.summons.noScene', { localize: true });
		return Promise.resolve(null);
	}

	const gridSize = canvas.scene.grid.size;
	const width = Math.max(1, widthInSquares) * gridSize;
	const height = Math.max(1, heightInSquares) * gridSize;

	const preview = new PIXI.Graphics();
	preview.eventMode = 'none';
	canvas.interface?.addChild(preview);

	const snap = (point: PickedSpot): PickedSpot => {
		if (canvas.grid?.isGridless) return point;
		return canvas.grid!.getSnappedPoint(point, { mode: CONST.GRID_SNAPPING_MODES.TOP_LEFT_CORNER });
	};

	let position = snap({ ...canvas.mousePosition });

	const drawPreview = () => {
		preview.clear();
		preview.lineStyle(3, 0x000000, 0.75);
		preview.beginFill(0xffffff, 0.25);
		preview.drawRect(position.x, position.y, width, height);
		preview.endFill();
	};

	drawPreview();

	return new Promise((resolve) => {
		let lastMove = Date.now();

		const cleanup = () => {
			canvas.stage?.off('mousemove', listeners.move);
			canvas.stage?.off('mousedown', listeners.click);
			canvas.stage?.off('rightdown', listeners.cancel);
			preview.destroy();
		};

		const listeners: PickListeners = {
			move: (event) => {
				event.stopPropagation();
				const now = Date.now();
				if (now - lastMove <= 30) return;

				canvasDragPan(event);
				const dest = event.getLocalPosition(canvas.stage!);
				position = event.shiftKey ? dest : snap(dest);
				drawPreview();
				lastMove = now;
			},

			click: (event) => {
				event.stopPropagation();
				cleanup();
				resolve(position);
			},

			cancel: (event) => {
				event.stopPropagation();
				cleanup();
				resolve(null);
			},
		};

		canvas.stage?.on('mousemove', listeners.move);
		canvas.stage?.once('mousedown', listeners.click);
		canvas.stage?.once('rightdown', listeners.cancel);
	});
}
