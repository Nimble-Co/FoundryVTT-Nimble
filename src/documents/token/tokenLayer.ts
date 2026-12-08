import { type PlacedToken, resizedPlace } from '#utils/actorTransformation/resizedPlace.js';
import { resizedWaypoints } from '#utils/actorTransformation/resizedWaypoints.js';
import { type TokenPlace, tokenSizeOf } from '#utils/actorTransformation/tokenSize.js';
import { NimbleToken } from './token.js';

interface DraggingLayer {
	_draggedToken?: unknown;
	_dragMovementAction: string | null;
	_movementPlanningContext?: { object?: unknown; allowedActions?: string[] | null } | null;
}

/** What Ctrl+Z needs to take back a change of tokens. Only a move has `movement`. */
interface UndoEntry {
	data: { _id: string; _movementHistory?: TokenPlace[] }[];
	options?: { movement?: Record<string, { waypoints: TokenPlace[] }> };
}

/**
 * While a dragged token carries a Movement Offer, the cycle key (Tab) takes the
 * drag round one ring: the offered movement, then each movement action core
 * cycles through, and back to the offer. Shift goes the other way, as in core.
 * For any other drag the key keeps core's behaviour.
 */
export class NimbleTokenLayer extends foundry.canvas.layers.TokenLayer {
	/** A Form changed the size of a token: Ctrl+Z of an earlier move must keep the new size. */
	resizeUndo(token: PlacedToken & { id: string }, from: TokenPlace, to: TokenPlace): void {
		for (const { data, options } of this.history as unknown as UndoEntry[]) {
			const move = options?.movement?.[token.id];
			if (!move) continue;
			move.waypoints = move.waypoints.map((place) => ({
				...place,
				...resizedPlace(token, place, tokenSizeOf(to)),
			}));
			for (const change of data) {
				if (change._id !== token.id || !change._movementHistory) continue;
				const { _movementHistory: path } = change;
				change._movementHistory = resizedWaypoints(token, path, from, to);
			}
		}
	}

	override _onCycleViewKey(event: KeyboardEvent): boolean {
		const layer = this as unknown as DraggingLayer;
		const token = layer._draggedToken;
		// Same guard as core's key handler: a tool with a control is active and no ruler is measuring.
		const tool = ui.controls?.tool as { control?: unknown } | undefined;
		const switchable = tool?.control && !canvas?.controls?.ruler?.active;
		// A planned movement with its own allowed actions never drags under the offer.
		const planned =
			layer._movementPlanningContext?.object === token &&
			!!layer._movementPlanningContext?.allowedActions;
		const next =
			switchable && !planned && token instanceof NimbleToken
				? token.nextDragAction(event.shiftKey)
				: undefined;
		if (next === undefined) return super._onCycleViewKey(event);
		layer._dragMovementAction = next;
		this.recalculatePlannedMovementPaths();
		return true;
	}
}
