import { SYSTEM_ID } from '#system';
import type { MeasurableTokenDocument, TokenPosition } from '#types/movement.js';
import { userItemDescription } from '#utils/documents/userItemDescription.js';
import type { OfferToNearbyRule } from '../../models/rules/offerToNearby.js';
import { rulesOfType } from '../actor/actorRules.js';
import { areAllies } from '../movement/alliesWithin.js';
import { spacesBetween } from '../movement/spacesBetween.js';
import {
	availableNearbyOffers,
	type NearbyAbility,
	type NearbyOffer,
	type NearbyOfferCandidate,
	type OfferUsage,
} from './nearbyOffers.js';

export const OFFER_USAGE_FLAG = 'nearbyOfferUses';

interface OfferActor {
	token?: TokenDocument | null;
	type?: string;
	items?: Iterable<{ uuid?: string; name?: string | null; img?: string | null }>;
	getFlag?(scope: string, key: string): unknown;
}

export function offerUsageOf(actor: OfferActor | null | undefined): OfferUsage {
	const stored = actor?.getFlag?.(SYSTEM_ID, OFFER_USAGE_FLAG);
	if (!stored || typeof stored !== 'object') return {};
	return Object.fromEntries(
		Object.entries(stored as Record<string, unknown>).filter(
			([, value]) => typeof value === 'number',
		),
	) as OfferUsage;
}

/** The ability belongs to the source token even when nobody can use it right now. */
export function nearbyAbilityOf(
	token: TokenDocument,
	rule: OfferToNearbyRule,
	range = rule.resolvedRange(),
): NearbyAbility | null {
	const item = rule.item;
	if (!item?.uuid) return null;
	const { activation } = (item.system ?? {}) as {
		activation?: { effects?: { type: string; formula?: string; damageType?: string }[] };
	};
	const damage: NearbyAbility['damage'] = [];
	// Conditional damage belongs to its branch, not the guaranteed damage line.
	for (const effect of activation?.effects ?? []) {
		if (effect?.type === 'damage' && effect.formula)
			damage.push({ formula: effect.formula, damageType: effect.damageType ?? '' });
	}
	return {
		// Foundry expands dots in flag keys into nested objects.
		offerId: `${token.id}:${item.uuid.replaceAll('.', '-')}`,
		itemUuid: item.uuid,
		name: item.name ?? '',
		img: item.img ?? '',
		sourceName: token.name ?? '',
		replaces: rule.replaces,
		checkSkill: rule.checkSkill,
		checkDc: rule.resolvedCheckDc(),
		successText: rule.successText,
		failureText: rule.failureText,
		range,
		whoMayUse: rule.whoMayUse,
		usesPerCreature: rule.usesPerCreature,
		description: rule.sheetText?.trim() || (item.system ? userItemDescription(item) : ''),
		damage,
	};
}

function positionOf(token: TokenDocument): TokenPosition {
	const { x, y, width, height, elevation, shape } = token._source ?? token;
	return { x, y, width, height, elevation, shape } as TokenPosition;
}

/** The token of a creature on the scene being looked at, when it has one. */
function tokenOf(actorId: string): TokenDocument | null {
	const tokens = canvas?.scene?.tokens ?? [];
	for (const token of tokens) {
		if ((token as { actorId?: string | null }).actorId === actorId) return token as TokenDocument;
	}
	return null;
}

/**
 * The items nearby creatures are offering this one.
 *
 * Worked out from where the tokens stand right now, so nothing is written to anybody when a
 * creature comes into range and nothing has to be cleaned up when it leaves.
 */
export default function collectNearbyOffers(
	actor: OfferActor & { id?: string | null },
	source?: TokenDocument,
): NearbyOffer[] {
	if (typeof canvas === 'undefined' || !canvas?.scene) return [];
	const myToken = actor.token ?? tokenOf(actor.id ?? '');
	if (!myToken) return [];

	const usage = offerUsageOf(actor);
	const candidates: NearbyOfferCandidate[] = [];

	for (const token of source ? [source] : canvas.scene.tokens) {
		const offering = token as TokenDocument & { id?: string | null; actor?: OfferActor | null };
		if (offering.id === myToken.id || (offering.hidden && !game.user?.isGM)) continue;
		const sourceActor = offering.actor;
		if (!sourceActor?.items) continue;

		const rules = rulesOfType(sourceActor as never, 'offerToNearby') as OfferToNearbyRule[];
		if (!rules.length) continue;

		const ranges = rules.map((rule) => rule.resolvedRange());
		// During token animation the document can still be between squares.
		const distance = spacesBetween(
			offering as unknown as MeasurableTokenDocument,
			myToken as unknown as MeasurableTokenDocument,
			{ a: positionOf(offering), b: positionOf(myToken) },
			Math.max(...ranges),
		);

		for (const [index, rule] of rules.entries()) {
			if (distance > ranges[index]) continue;
			const ability = nearbyAbilityOf(offering, rule, ranges[index]);
			if (!ability) continue;
			candidates.push({
				...ability,
				distance,
				isAlly: areAllies(offering as TokenDocument, myToken),
				isHero: actor.type === 'character',
				usedCount: usage[ability.offerId] ?? 0,
			});
		}
	}

	return availableNearbyOffers(candidates);
}
