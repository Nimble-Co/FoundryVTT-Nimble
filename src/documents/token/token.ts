import type { ArmedMovementOffer } from '#types/movement.js';
import { cycleOfferedDragAction } from '#utils/movement/cycleOfferedDragAction.js';
import { movementOfferAction } from '#utils/movement/movementActions.js';
import { findArmedMovementOffer } from '#utils/movement/movementOffers.js';
import { tagDragMovements } from '#utils/movement/movementOfferTag.js';
import { teleportStreakAlpha } from '../../canvas/teleportStreak/teleportStreak.js';
import { type OutlinedToken, TeleportRangeOutline } from './teleportRangeOutline.js';

interface ConstrainOptions {
	ignoreWalls?: boolean;
	ignoreCost?: boolean;
}

interface DropOptions {
	constrainOptions?: object;
	movement: Record<string, { constrainOptions?: object }>;
}

interface DropEvent {
	interactionData: { contexts: Record<string, { token: unknown }> };
}

type DragEvent = Parameters<foundry.canvas.placeables.Token['_initializeDragLeft']>[0];

interface SelectableAction {
	canSelect(token: TokenDocument): boolean;
}

interface DraggingLayer {
	/** Set by core when the user picks a movement action for this drag with the cycle key. */
	_dragMovementAction?: string | null;
	_draggedToken?: unknown;
}

/**
 * A token that carries a Movement Offer drags under that offer: the Movement is
 * labelled Free Move or Forced Movement, or uses core's blink mode for a
 * teleport, and the ruler shows how far the offer reaches. A teleport also
 * outlines the spaces in range, on the screen of the user who drags. Nothing
 * stops the drag from going further; what the extra spaces mean is for the
 * table to decide.
 */
export class NimbleToken extends foundry.canvas.placeables.Token {
	#teleportOutline = new TeleportRangeOutline();

	/**
	 * The offer this token's drags can move under: the one it carries, unless the
	 * GM turns on core Unconstrained Movement, which is how a GM puts a token
	 * wherever they want.
	 */
	#availableDragOffer(): ArmedMovementOffer | null {
		// @ts-expect-error - fvtt-types does not declare the v14 drag option seams
		const base = super._getDragConstrainOptions() as ConstrainOptions;
		if (base.ignoreWalls && base.ignoreCost) return null;
		const uuid = this.document.uuid;
		return uuid ? findArmedMovementOffer(uuid) : null;
	}

	/**
	 * The offer this drag moves under, unless the user switched the drag to another movement action.
	 * Blink picked by hand is still an offered teleport.
	 */
	#dragOffer(): ArmedMovementOffer | null {
		const picked = (this.layer as unknown as DraggingLayer)._dragMovementAction;
		const offer = this.#availableDragOffer();
		if (!offer) return null;
		if (!picked) return offer;
		return picked === movementOfferAction(offer.kind) ? offer : null;
	}

	/** The offer the user can switch this token's current drag to and from with the cycle key, if any. */
	switchableDragOffer(): ArmedMovementOffer | null {
		if ((this.layer as unknown as DraggingLayer)._draggedToken !== this) return null;
		return this.#availableDragOffer();
	}

	/**
	 * The movement action the cycle key switches this token's drag to, where null
	 * is the offered movement. Undefined when there is no offer to cycle with.
	 */
	nextDragAction(reverse = false): string | null | undefined {
		const offer = this.switchableDragOffer();
		if (!offer) return undefined;
		// The actions core's own cycle goes through for a dragged token. The offered one is the null stop.
		const own = this.document.movementAction;
		const offered = movementOfferAction(offer.kind);
		const actions = Object.entries(
			CONFIG.Token.movement.actions as unknown as Record<string, SelectableAction>,
		)
			.filter(([action, config]) => config.canSelect(this.document) || action === own)
			.map(([action]) => action)
			.filter((action) => action !== offered);
		const current = (this.layer as unknown as DraggingLayer)._dragMovementAction ?? null;
		return cycleOfferedDragAction(actions, current, reverse);
	}

	/** Core's blink mode stops at walls; a drag under an offered teleport goes through them. */
	_getDragConstrainOptions(): ConstrainOptions {
		// @ts-expect-error - fvtt-types does not declare the v14 drag option seams
		const options = super._getDragConstrainOptions() as ConstrainOptions;
		return this.#dragOffer()?.kind === 'teleport' ? { ...options, ignoreWalls: true } : options;
	}

	/** Outlines the range while this token is dragged under an offered teleport, and only then. */
	#refreshTeleportOutline(): void {
		const offer = this.#dragOffer();
		if (offer?.kind !== 'teleport') this.#teleportOutline.hide();
		else if (!this.#teleportOutline.shown)
			this.#teleportOutline.show(this as unknown as OutlinedToken, offer);
	}

	/** Each dragged token of the system, from the drag contexts of core. */
	static #draggedTokens(event: DragEvent): NimbleToken[] {
		const { contexts } = (event as unknown as Partial<DropEvent>).interactionData ?? {};
		return Object.values(contexts ?? {})
			.map(({ token }) => token)
			.filter((token): token is NimbleToken => token instanceof NimbleToken);
	}

	protected override _initializeDragLeft(event: DragEvent): void {
		super._initializeDragLeft(event);
		for (const token of NimbleToken.#draggedTokens(event)) token.#refreshTeleportOutline();
	}

	/** The cycle key can switch the drag to and from the teleport, so the outline follows it. */
	protected override _onDragLeftMove(event: DragEvent): void {
		super._onDragLeftMove(event);
		for (const token of NimbleToken.#draggedTokens(event)) token.#refreshTeleportOutline();
	}

	protected override _finalizeDragLeft(event: DragEvent): void {
		for (const token of NimbleToken.#draggedTokens(event)) token.#teleportOutline.hide();
		super._finalizeDragLeft(event);
	}

	/** A token that teleports shows only when its streak lands. */
	protected override _getTargetAlpha(): number {
		return super._getTargetAlpha() * teleportStreakAlpha(this);
	}

	/** Labels the drag, so an offered Movement never draws on the creature's own speed. */
	_getDragMovementAction(): string {
		const offer = this.#dragOffer();
		// @ts-expect-error - fvtt-types does not declare the v14 drag option seams
		if (!offer) return super._getDragMovementAction() as string;
		return movementOfferAction(offer.kind);
	}

	/**
	 * Names each dragged token's own offer on the drop, so the GM records every
	 * Movement against the offer its token carries.
	 */
	// @ts-expect-error - fvtt-types declares the v13 return; v14 returns [updates, options]
	protected override _prepareDragLeftDropUpdates(event: DropEvent): [object[], DropOptions] {
		const [updates, options] = super._prepareDragLeftDropUpdates(event as never) as unknown as [
			object[],
			DropOptions,
		];
		const { contexts } = event.interactionData;
		const movement = tagDragMovements(options.movement, options.constrainOptions, (id) => {
			const token = contexts[id]?.token;
			const offer = token instanceof NimbleToken ? token.#dragOffer() : null;
			return offer ? { messageId: offer.messageId, offerId: offer.id } : null;
		});
		return [updates, { ...options, movement }];
	}
}
