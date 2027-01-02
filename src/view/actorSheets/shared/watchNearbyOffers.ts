import { rulesOfType } from '#utils/actor/actorRules.js';
import collectNearbyOffers from '#utils/companions/collectNearbyOffers.js';
import type { NearbyOffer } from '#utils/companions/nearbyOffers.js';

const rangeFields = [
	'x',
	'y',
	'elevation',
	'width',
	'height',
	'shape',
	'disposition',
	'hidden',
	'actorId',
];

/** One subscription per open sheet. Batch a group move and redraw only if its offers changed. */
export function watchNearbyOffers(
	actor: Parameters<typeof collectNearbyOffers>[0],
	visible: () => readonly NearbyOffer[],
	update: () => void,
): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	function schedule() {
		if (timer !== undefined) return;
		timer = setTimeout(() => {
			timer = undefined;
			const previous = visible();
			const next = collectNearbyOffers(actor);
			if (
				next.length !== previous.length ||
				next.some((offer, i) => offer.offerId !== previous[i].offerId)
			)
				update();
		}, 0);
	}

	function changed(token: TokenDocument) {
		if (timer !== undefined || token.parent?.id !== canvas.scene?.id) return;
		if (
			token.actorId === actor.id ||
			visible().some((offer) => offer.offerId.startsWith(`${token.id}:`)) ||
			rulesOfType(token.actor as never, 'offerToNearby').length
		)
			schedule();
	}
	const created = Hooks.on('createToken', changed);
	const removed = Hooks.on('deleteToken', changed);
	const moved = Hooks.on('updateToken', (token, changes) => {
		if (rangeFields.some((key) => key in changes)) changed(token);
	});
	const ready = Hooks.on('canvasReady', schedule);
	return () => {
		clearTimeout(timer);
		Hooks.off('createToken', created);
		Hooks.off('deleteToken', removed);
		Hooks.off('updateToken', moved);
		Hooks.off('canvasReady', ready);
	};
}
