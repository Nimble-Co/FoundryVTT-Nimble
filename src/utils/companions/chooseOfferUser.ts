import localize from '#utils/localize.js';
import collectNearbyOffers from './collectNearbyOffers.js';
import useNearbyOffer from './useNearbyOffer.js';

/** Using an offered check from its owner's sheet still needs a creature to make the check. */
export default async function chooseOfferUser(
	itemUuid: string,
	name: string,
	offerId?: string,
): Promise<void> {
	const source = offerId ? canvas?.scene?.tokens.get(offerId.split(':')[0]) : undefined;
	if (offerId && !source) return;
	const users: { actor: Actor; name: string; offerId: string }[] = [];
	for (const token of canvas?.scene?.tokens ?? []) {
		const actor = token.actor;
		if (!actor?.isOwner || (token.hidden && !game.user?.isGM)) continue;
		const offer = collectNearbyOffers(actor as never, source).find(
			(entry) => entry.itemUuid === itemUuid && (!offerId || entry.offerId === offerId),
		);
		if (offer) users.push({ actor, offerId: offer.offerId, name: token.name ?? '' });
	}
	if (!users.length) {
		ui.notifications?.warn(localize('NIMBLE.companions.noUser'));
		return;
	}
	const title = localize('NIMBLE.companions.chooseUser', { name });
	const options = users
		.map(
			(user, index) => `<option value="${index}">${foundry.utils.escapeHTML(user.name)}</option>`,
		)
		.join('');
	const answer = (await foundry.applications.api.DialogV2.input({
		window: { title },
		content: `<label>${foundry.utils.escapeHTML(title)}<select name="user">${options}</select></label>`,
		rejectClose: false,
	} as never)) as { user?: string } | null;
	if (answer?.user == null) return;
	const selected = users[Number(answer.user)];
	if (selected) await useNearbyOffer(selected.actor as never, selected.offerId);
}
