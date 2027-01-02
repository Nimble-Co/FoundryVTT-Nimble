import { SYSTEM_ID } from '#system';
import type { SkillKeyType } from '#types/skillKey.js';
import localize from '#utils/localize.js';
import summonerOfToken from '#utils/summons/summonerOfToken.js';
import collectNearbyOffers, { OFFER_USAGE_FLAG, offerUsageOf } from './collectNearbyOffers.js';
import { usageAfterTaking } from './nearbyOffers.js';
import offerDamageRollData from './offerDamageRollData.js';
import offerSkillCheck from './offerSkillCheck.js';

interface OfferUser {
	id?: string | null;
	type?: string;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

interface OfferedItem {
	name?: string | null;
	activate?(options?: {
		fastForward?: boolean;
		rollData?: Record<string, number>;
	}): Promise<unknown>;
	use?(): Promise<unknown>;
	system?: { activation?: { effects?: unknown } };
}

/**
 * Takes an offer a nearby creature is making.
 *
 * The item belongs to the creature making the offer and is used from there. A formula may also
 * read two numbers that exist only for this use: `@checkTotal`, the check the taker just made,
 * and `@summonerLevel`, the level of the hero who summoned the creature. The total is the one on
 * the check as the offer is taken. Rerolling that check afterwards leaves the damage card as it
 * was posted.
 */
export default async function useNearbyOffer(actor: OfferUser, offerId: string): Promise<void> {
	const offer = collectNearbyOffers(actor as never).find((entry) => entry.offerId === offerId);
	if (!offer) return;

	const item = (await fromUuid(offer.itemUuid)) as OfferedItem | null;
	if (!item) return;

	const formulas = formulasIn(item.system?.activation?.effects);
	let checkTotal: number | null = null;
	if (offer.checkSkill) {
		// The check belongs to whoever is setting the creature off, so it rolls here rather than
		// on the creature making the offer, which may be a monster with no skills at all.
		const check = await offerSkillCheck(
			actor as never,
			offer.checkSkill as SkillKeyType,
			offer.checkDc,
			offer.sourceName,
		);
		if (check.kind === 'cancelled') return;
		if (check.kind === 'rolled') checkTotal = check.total;
		if (check.kind === 'unrolled' && formulas.some((formula) => formula.includes('@checkTotal'))) {
			checkTotal = await askJudgedCheckTotal(offer.sourceName);
			if (checkTotal == null) return;
		}
	}

	const needsLevel = formulas.some((formula) => formula.includes('@summonerLevel'));
	const summoner = needsLevel ? summonerOfToken(offeringTokenId(offerId), game.actors ?? []) : null;
	const prepared = offerDamageRollData({
		formulas,
		summonerLevel: characterLevel(summoner),
		checkTotal,
	});
	if (!prepared.ok) {
		ui.notifications?.error(
			localize('NIMBLE.companions.missingSummoner', { source: item.name ?? offer.sourceName }),
		);
		return;
	}

	const options =
		prepared.fastForward || Object.keys(prepared.rollData).length > 0
			? {
					...(prepared.fastForward ? { fastForward: true as const } : {}),
					...(Object.keys(prepared.rollData).length > 0 ? { rollData: prepared.rollData } : {}),
				}
			: undefined;
	const card = item.activate ? await item.activate(options) : await item.use?.();
	if (item.activate && !card) return;

	await actor.setFlag?.(
		SYSTEM_ID,
		OFFER_USAGE_FLAG,
		usageAfterTaking(offerUsageOf(actor), offerId),
	);
}

/** The token the offer id was built from: `${tokenId}:${itemUuid}`. */
function offeringTokenId(offerId: string): string {
	const split = offerId.indexOf(':');
	return split === -1 ? offerId : offerId.slice(0, split);
}

function characterLevel(actor: unknown): number | null {
	// The world actor list is typed without `levels`. That field is the hero's character level.
	const levels =
		actor && typeof actor === 'object'
			? (actor as { levels?: { character?: unknown } }).levels
			: null;
	const level = levels?.character;
	return typeof level === 'number' && Number.isFinite(level) ? level : null;
}

function formulasIn(effects: unknown): string[] {
	if (!Array.isArray(effects)) return [];
	const formulas: string[] = [];
	for (const node of effects) {
		if (!node || typeof node !== 'object') continue;
		const record = node as { formula?: unknown; on?: Record<string, unknown> };
		if (typeof record.formula === 'string') formulas.push(record.formula);
		if (record.on) {
			for (const children of Object.values(record.on)) formulas.push(...formulasIn(children));
		}
	}
	return formulas;
}

/** A creature with no skill to roll: the table judged the check, so ask what it totalled. */
async function askJudgedCheckTotal(sourceName: string): Promise<number | null> {
	const answer = (await foundry.applications.api.DialogV2.input({
		window: { title: localize('NIMBLE.companions.judgedCheckTitle', { source: sourceName }) },
		content: `<div class="form-group"><label for="nimble-judged-check">${localize('NIMBLE.companions.judgedCheckLabel')}</label><input id="nimble-judged-check" type="number" name="total" required autofocus></div>`,
		ok: { label: localize('NIMBLE.companions.judgedCheckOk') },
		rejectClose: false,
	} as never)) as { total?: unknown } | null;
	const total = Number(answer?.total);
	return Number.isFinite(total) ? total : null;
}
