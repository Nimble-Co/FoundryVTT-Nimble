import { ruleLabel } from '#utils/actor/actorRules.js';
import { askOwner } from './askOwner.js';
import type { MoveDirection } from './offerWoundMove.js';
import type { PendingMove, WoundSource } from './pendingWound.js';
import { rulesWatching, type WoundCreature } from './rulesWatching.js';

export type DropResponse = 'land' | 'prevent' | 'floor';

export interface WouldDropPlan {
	response: 'prevent' | 'floor';
	/** The uuid of the item whose use is the question. A use prevents the drop. */
	useItem?: string;
	woundInstead: number;
	moveDistance: number;
	moveDirection?: MoveDirection;
}

export interface WouldDropOffer {
	name: string;
	response: 'prevent' | 'floor';
}

export interface WouldDropRequest {
	actor: WoundCreature;
	source?: WoundSource | null;
	/** True when the drop comes from an attack card. Setting HP to 0 is not an attack. */
	attack?: boolean;
	/** The damage that would drop the creature. Null when HP is set to 0. */
	damage?: number | null;
	choose?: (offer: WouldDropOffer) => Promise<boolean>;
	watchers?: readonly WoundCreature[];
}

export interface WouldDropOutcome {
	response: DropResponse;
	woundInstead: number;
	moves: PendingMove[];
}

interface DropRule {
	type?: string;
	watch?: string;
	reach?: number;
	priority?: number;
	appliesTo?: () => boolean;
	choice?: string;
	response?: string;
	label?: string;
	parentDocument?: { name?: string | null } | null;
	matchesDrop?: (request: WouldDropRequest) => boolean;
	planDrop?: (mover: WoundCreature) => WouldDropPlan;
	commitDrop?: () => Promise<void> | void;
}

async function askDrop(
	holder: WoundCreature,
	offer: WouldDropOffer,
	plan: WouldDropPlan,
	request: WouldDropRequest,
): Promise<boolean> {
	if (!plan.useItem) {
		if (request.choose) return request.choose(offer);
		return askOwner(holder, { kind: 'drop', name: offer.name });
	}
	const other = holder !== request.actor && holder.uuid !== request.actor.uuid;
	return askOwner(holder, {
		kind: 'useItem',
		name: offer.name,
		itemUuid: plan.useItem,
		damage: request.damage ?? null,
		...(other ? { creature: request.actor.name ?? '' } : {}),
	});
}

async function finish(
	request: WouldDropRequest,
	rule: DropRule,
	plan: WouldDropPlan,
): Promise<WouldDropOutcome> {
	try {
		await rule.commitDrop?.();
	} catch (error) {
		console.error('Nimble | A drop rule could not spend its charge.', error);
	}
	const actor = request.actor;
	const moves: PendingMove[] = [];
	const direction = plan.moveDirection === 'away' ? 'away' : 'any';
	if (plan.moveDistance >= 1) {
		const name = ruleLabel(rule);
		moves.push({ actorUuid: actor.uuid ?? '', distance: plan.moveDistance, name, direction });
		try {
			const { offerWoundMove } = await import('./offerWoundMove.js');
			await offerWoundMove(actor, plan.moveDistance, name, {
				direction,
				origin: request.source,
			});
		} catch {
			// The move is on the outcome. Posting it must not force the drop through.
		}
	}
	const woundInstead = Number.isFinite(plan.woundInstead)
		? Math.max(0, Math.floor(plan.woundInstead))
		: 0;
	return { response: plan.response, woundInstead, moves };
}

/**
 * What happens when HP would fall from above 0 to 0. `land` is the default:
 * HP becomes 0 and the caller grants the Wound that drop causes. `prevent`
 * writes nothing. `floor` leaves the creature at 1 HP and does not grant that
 * Wound. `woundInstead` is a separate gain for the caller to apply.
 */
export async function resolveWouldDropToZero(request: WouldDropRequest): Promise<WouldDropOutcome> {
	const watching = rulesWatching<DropRule>(request.actor, 'wouldDropToZero', request.watchers);
	const matches = (rule: DropRule) => !rule.matchesDrop || rule.matchesDrop(request);
	const asks = (rule: DropRule) => rule.choice === 'offer' || rule.response === 'useItem';
	const automatics = watching.filter(({ rule }) => !asks(rule) && matches(rule));
	const first = automatics[0];
	if (first) {
		const plan = first.rule.planDrop?.(request.actor);
		if (plan) return finish(request, first.rule, plan);
	}

	for (const { rule, holder } of watching) {
		if (!asks(rule) || !matches(rule)) continue;
		const plan = rule.planDrop?.(request.actor);
		if (!plan) continue;
		const accepted = await askDrop(
			holder,
			{ name: ruleLabel(rule), response: plan.response },
			plan,
			request,
		);
		if (!accepted) continue;
		return finish(request, rule, plan);
	}

	return { response: 'land', woundInstead: 0, moves: [] };
}
