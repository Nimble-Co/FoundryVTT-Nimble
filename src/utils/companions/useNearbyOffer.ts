import type { ItemActivationManager } from '#managers/ItemActivationManager.js';
import { SYSTEM_ID } from '#system';
import type { SkillKeyType } from '#types/skillKey.js';
import { rulesOfType } from '#utils/actor/actorRules.js';
import { keyedQueue } from '#utils/keyedQueue.js';
import localize from '#utils/localize.js';
import { resultOfCheckRoll } from '#utils/rolls/checkResult.js';
import summonerOfToken from '#utils/summons/summonerOfToken.js';
import type { NimbleRoll } from '../../dice/NimbleRoll.js';
import collectNearbyOffers, { OFFER_USAGE_FLAG, offerUsageOf } from './collectNearbyOffers.js';
import { type NearbyOffer, usageAfterTaking } from './nearbyOffers.js';
import offerDamageRollData from './offerDamageRollData.js';
import offerSkillCheck, { type OfferCheck } from './offerSkillCheck.js';

const offers = keyedQueue();

interface OfferUser {
	name?: string | null;
	uuid?: string;
	permission?: number;
	id?: string | null;
	type?: string;
	getFlag?(scope: string, key: string): unknown;
	setFlag?(scope: string, key: string, value: unknown): Promise<unknown>;
}

interface OfferedItem {
	name?: string | null;
	activate?(options?: ItemActivationManager.ActivationOptions): Promise<unknown>;
	use?(): Promise<unknown>;
	system?: { activation?: { effects?: unknown } };
}

export default async function useNearbyOffer(actor: OfferUser, offerId: string): Promise<void> {
	await offers.run(actor.uuid ?? actor.id ?? offerId, async () => {
		const offer = collectNearbyOffers(actor as never).find((entry) => entry.offerId === offerId);
		if (offer) await takeOffer(actor, offer);
	});
}

/** Run only on the placing client, after the cast links each new token to its summoner. */
export async function usePlacementAbilities(
	actor: OfferUser,
	tokenIds: readonly string[],
): Promise<void> {
	for (const id of tokenIds) {
		const token = canvas.scene?.tokens.get(id);
		if (!token?.actor) continue;
		const items = new Set(
			rulesOfType(token.actor as { rules?: unknown }, 'offerToNearby')
				.filter((rule) => rule.useOnPlacement && !rule.disabled)
				.map((rule) => rule.item?.uuid),
		);
		if (!items.size) continue;
		await offers.run(actor.uuid ?? actor.id ?? id, async () => {
			for (const offer of collectNearbyOffers(actor as never, token)) {
				if (items.has(offer.itemUuid)) await takeOffer(actor, offer);
			}
		});
	}
}

async function takeOffer(actor: OfferUser, offer: NearbyOffer): Promise<void> {
	const { offerId } = offer;
	const item = (await fromUuid(offer.itemUuid)) as OfferedItem | null;
	if (!item) return;

	const formulas = formulasIn(item.system?.activation?.effects);
	let checkTotal: number | null = null;
	let offerCheck: OfferCheck | undefined;
	let offerCheckRoll: NimbleRoll | undefined;
	let visibilityMode: string | undefined;
	if (offer.checkSkill) {
		// The check belongs to whoever is setting the creature off, so it rolls here rather than
		// on the creature making the offer, which may be a monster with no skills at all.
		const check = await offerSkillCheck(
			actor as never,
			offer.checkSkill as SkillKeyType,
			offer.checkDc,
			offer.name,
		);
		if (check.kind === 'cancelled') return;
		if (check.kind === 'rolled') {
			checkTotal = check.total;
			offerCheckRoll = check.roll;
			visibilityMode = check.visibilityMode;
		}
		if (check.kind === 'unrolled' && formulas.some((formula) => formula.includes('@checkTotal'))) {
			checkTotal = await askJudgedCheckTotal(offer.sourceName);
			if (checkTotal == null) return;
		}
		if (checkTotal != null) {
			const result = resultOfCheckRoll({
				kind: 'skillCheck',
				rollTotal: checkTotal,
				terms: offerCheckRoll?.terms ?? [],
				changes: [],
				dc: offer.checkDc,
			});
			const text =
				result === 'succeeded' ? offer.successText : result === 'failed' ? offer.failureText : '';
			const name = actor.name ?? '';
			offerCheck = {
				actor: name,
				hasRoll: !!offerCheckRoll,
				actorType: actor.type,
				permissions: actor.permission,
				skill: offer.checkSkill as SkillKeyType,
				dc: offer.checkDc,
				total: checkTotal,
				result,
				instruction: (text ?? '').replaceAll('{actor}', () => name),
			};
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

	const options: ItemActivationManager.ActivationOptions = {};
	if (prepared.fastForward) options.fastForward = true;
	if (Object.keys(prepared.rollData).length) options.rollData = prepared.rollData;
	if (offerCheck) {
		if (prepared.rollData.summonerLevel != null)
			offerCheck.summonerLevel = prepared.rollData.summonerLevel;
		options.offerCheck = offerCheck;
		if (offerCheckRoll) options.offerCheckRoll = offerCheckRoll;
		if (visibilityMode) options.visibilityMode = visibilityMode;
	}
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
