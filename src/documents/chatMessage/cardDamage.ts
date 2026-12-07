import type { DefendEffect } from '#types/defend.d.ts';
import type { DamageOutcomeNode, EffectNode } from '#types/effectTree.js';
import type { AreaMaximizeFor, HeldChange } from '#types/heldChange.d.ts';
import { type AttackActivation, deliveryOfCard } from '#utils/damage/attackDelivery.js';
import { getBankedDamageReduction } from '#utils/damage/bankedDamageReduction.js';
import { damageTypesOf } from '#utils/damage/damageTaken.js';
import {
	type DamageApplyOptions,
	type DamageApplyOutcome,
	type DamagePacket,
	type DefendDamage,
	packetsFor,
	type ResolvedDamageForActor,
	resolveDamageForActor,
	type TargetDamageBreakdown,
} from '#utils/damage/resolveDamage.js';
import { defendEffectsOf } from '#utils/defend/defendRecords.js';
import { maximizedPackets } from '#utils/heldChange/areaMaximize.js';
import { heldMaximizeOnAreaTarget } from '#utils/heldChange/heldChange.js';
import localize from '#utils/localize.ts';
import { asksSave } from '#utils/saveRequest/saveRequests.js';
import type { DamageRoll } from '../../dice/DamageRoll.js';
import { mayActHere } from '../../utils/chat/cardOperations.js';
import { noDamageTargetsOf } from '../../utils/rolls/cardRollState.js';

export type HpMutableActor = Actor.Implementation &
	Pick<NimbleBaseActorInterface, 'applyDamage' | 'applyHealing' | 'setCurrentHP' | 'setTempHP'>;

/** The parts of a card's system data that its damage reads. */
export interface DamageCardSystem {
	targets?: string[];
	isCritical?: boolean;
	isMiss?: boolean;
	totalDamage?: unknown;
	activation?: AttackActivation & { effects?: unknown[]; [key: string]: unknown };
	featureType?: string;
	[key: string]: unknown;
}

/** What the damage of a card reads from the card. */
export interface DamageCard {
	id(): string | null;
	isActivationCard(): boolean;
	isMinionGroupAttack(): boolean;
	system(): DamageCardSystem;
	effectNodes(): EffectNode[][];
	/** The creature that made the card: the speaker's token actor, else the speaker's actor. */
	attacker(): Actor | null;
	/** The first attack against this creature this round. Reading it does not spend it. */
	halvesFirstAttack(actor: Actor.Implementation): boolean;
	/** A roll of the card has a result to keep first. */
	pendingKeep(): boolean;
	/** This client's user may apply the card's damage. */
	mayApply(): boolean;
	/** The card already recorded the damage it removed. */
	isApplied(): boolean;
	/** The creature that used the item, and its token. */
	user(): { tokenUuid: string | null; actor: HpMutableActor | null };
	/** What an outcome dealt to the user, once taken. */
	userDamageTaken(nodeId: string): { amount: number } | null;
}

/** The damage of an outcome that the creature that used the item takes, as its button shows it. */
export interface UserDamageState {
	/** After the user's defenses; null when the user has no token on the scene. */
	amount: number | null;
	/** What it dealt, once taken. */
	taken: number | null;
	userName: string;
	/** This client's user may click: the GM, or a player who owns the user. */
	mayTake: boolean;
	/** A roll of the card has a result to keep first. */
	waits: boolean;
}

export interface DamageApplicationTarget {
	actor: HpMutableActor;
	adjustedDamage: number;
	usedVulnerabilities: HeldChange[];
	/** The change that maximized an area roll against this target. */
	usedMaximize: HeldChange | null;
	/** The damage types that dealt more than 0 to this target. */
	damageTypes: string[];
	/** The token this damage was applied through. */
	tokenUuid: string;
	/** The outcome-scaled roll, before armor and other defenses. */
	rolledDamage: number;
}

/** A targeted token, in the card's target order, whether or not it takes damage. */
export interface ConsideredDamageTarget {
	uuid: string;
	tokenName: string;
	actor: HpMutableActor;
	/** Null when this target takes none of the attack. */
	application: DamageApplicationTarget | null;
}

export interface DamageApplicationPlan {
	hasTargets: boolean;
	applicableTargets: DamageApplicationTarget[];
	/** Every resolved target, in the order the card lists them. */
	considered: ConsideredDamageTarget[];
	zeroDamageTargetNames: string[];
	/** The creatures the card hits for 0 damage. A crit still hits them. */
	zeroDamageActors: HpMutableActor[];
	/** Targets whose banked one-shot reduction is consumed by this application */
	bankedReductionActors: HpMutableActor[];
}

/** The armor steps lower that a damage node asks for, as damage options. */
function lowerArmorStepsOf(node: object): { lowerArmorSteps?: number } {
	const steps = (node as { lowerArmorSteps?: number }).lowerArmorSteps;
	return steps ? { lowerArmorSteps: steps } : {};
}

/** An area attack rolls once; a target that holds a maximize change takes the highest total alone. */
function areaMaximizeOf(
	system: DamageCardSystem,
	attacker: Actor | null,
): AreaMaximizeFor | undefined {
	const { activation } = system;
	if (!activation?.acquireTargetsFromTemplate || !activation.template?.shape) return undefined;
	const delivery = deliveryOfCard(system, attacker);
	return (actor) => heldMaximizeOnAreaTarget(actor as never, attacker as never, delivery);
}

export function actorOfToken(uuid: string): HpMutableActor | null {
	return ((fromUuidSync(uuid) as TokenDocument | null)?.actor as HpMutableActor | null) ?? null;
}

function tokenLabel(tokenDocument: TokenDocument | null, actor: { name?: string | null }): string {
	return tokenDocument?.name || actor.name || localize('NIMBLE.ui.heroicActions.unknown');
}

function buildDamageApplicationPlan(params: {
	targets: string[];
	packets: DamagePacket[];
	noDamageTargets?: ReadonlyMap<string, unknown>;
	defendEffects?: ReadonlyMap<string, DefendEffect>;
	/** An area card: the change on a target that maximizes the roll against it. */
	areaMaximizeFor?: AreaMaximizeFor;
	/** The first attack against this creature this round. Read-only: applying the damage records it. */
	firstAttackHalveFor?: (actor: HpMutableActor) => boolean;
}): DamageApplicationPlan {
	const applicableTargets: DamageApplicationTarget[] = [];
	const considered: ConsideredDamageTarget[] = [];
	const zeroDamageTargetNames = new Set<string>();
	const zeroDamageActors = new Set<HpMutableActor>();
	const bankedReductionActors = new Set<HpMutableActor>();

	for (const uuid of params.targets) {
		const tokenDocument = fromUuidSync(uuid) as TokenDocument | null;
		const actor = tokenDocument?.actor as HpMutableActor | null;
		if (!actor) continue;
		const tokenName = tokenLabel(tokenDocument, actor);

		// Before any reduction: this target's bank stays for an attack that hurts it.
		const defend = params.defendEffects?.get(uuid);
		if (params.noDamageTargets?.has(uuid) || defend?.zero) {
			zeroDamageActors.add(actor);
			zeroDamageTargetNames.add(tokenName);
			considered.push({ uuid, tokenName, actor, application: null });
			continue;
		}

		// A banked reduction is one-shot: when the same actor is targeted through
		// multiple tokens, only its first application entry gets the bank. It is
		// only consumed when the attack would otherwise deal damage — immunity or
		// armor zeroing it leaves the bank in place.
		const availableBank = bankedReductionActors.has(actor) ? 0 : getBankedDamageReduction(actor);
		const usedMaximize = params.areaMaximizeFor?.(actor) ?? null;
		const ownPackets = packetsFor(params.packets, uuid);
		const packets = usedMaximize ? maximizedPackets(ownPackets) : ownPackets;
		const resolved = resolveDamageForActor(actor, packets, {
			availableBank,
			defend,
			firstAttackHalve: params.firstAttackHalveFor?.(actor) === true,
		});
		if (resolved.consumedBank) bankedReductionActors.add(actor);

		if (!Number.isFinite(resolved.total) || resolved.total <= 0) {
			zeroDamageActors.add(actor);
			zeroDamageTargetNames.add(tokenName);
			considered.push({ uuid, tokenName, actor, application: null });
			continue;
		}

		const application: DamageApplicationTarget = {
			actor,
			tokenUuid: uuid,
			rolledDamage: resolved.components.reduce((sum, part) => sum + part.damageBeforeDefenses, 0),
			adjustedDamage: resolved.total,
			usedVulnerabilities: resolved.usedVulnerabilities,
			usedMaximize,
			damageTypes: damageTypesOf(resolved.components),
		};
		applicableTargets.push(application);
		considered.push({ uuid, tokenName, actor, application });
	}

	return {
		hasTargets: params.targets.length > 0,
		applicableTargets,
		considered,
		zeroDamageTargetNames: [...zeroDamageTargetNames],
		zeroDamageActors: [...zeroDamageActors],
		bankedReductionActors: [...bankedReductionActors],
	};
}

/** What the damage of a card does to a creature. */
export class CardDamage {
	readonly #card: DamageCard;

	constructor(card: DamageCard) {
		this.#card = card;
	}

	/** The card's damage packets that would actually remove HP. */
	packets(): DamagePacket[] {
		return removesHp(this.#collect());
	}

	/** The packets of one outcome that the user takes, while the card shows that outcome. */
	userPackets(nodeId: string): DamagePacket[] {
		return removesHp(this.#collect({ userNodeId: nodeId }));
	}

	/** Each target's damage from these packets, after its defenses, its Defend and the card's changes. */
	plan(packets: DamagePacket[]): DamageApplicationPlan {
		const system = this.#card.system();
		return buildDamageApplicationPlan({
			targets: system.targets || [],
			packets,
			noDamageTargets: noDamageTargetsOf(system),
			defendEffects: defendEffectsOf(system),
			areaMaximizeFor: areaMaximizeOf(system, this.#card.attacker()),
			firstAttackHalveFor: (actor) => this.#card.halvesFirstAttack(actor),
		});
	}

	/** A crit still hits a target it deals 0 damage: the targets that it asks for a save. */
	critSaversAtZero(plan: DamageApplicationPlan): HpMutableActor[] {
		const system = this.#card.system();
		if (!system.isCritical || system.isMiss) return [];
		return plan.zeroDamageActors.filter((actor) => asksSave(actor as never, 'critReceived'));
	}

	/** Whether one packet of damage can be applied. */
	canApply(value: number, options?: DamageApplyOptions): boolean {
		if (!this.#card.isActivationCard() || this.#card.pendingKeep()) return false;
		if (options?.outcome === 'noDamage') return false;

		const damage = Math.floor(Number(value));
		if (!Number.isFinite(damage) || damage <= 0) return false;

		return this.#canApplyPackets([{ value: damage, options: options ?? {} }]);
	}

	/** Whether the card's single Apply Damage control should be live. */
	canApplyAll(): boolean {
		if (!this.#card.isActivationCard() || this.#card.pendingKeep()) return false;
		if (!this.#card.mayApply() || this.#card.isApplied()) return false;

		const packets = this.packets();
		if (packets.length < 1) return false;

		return this.#canApplyPackets(packets);
	}

	#canApplyPackets(packets: DamagePacket[]): boolean {
		const system = this.#card.system();
		const plan = buildDamageApplicationPlan({
			targets: system.targets || [],
			packets,
			noDamageTargets: noDamageTargetsOf(system),
			defendEffects: defendEffectsOf(system),
			firstAttackHalveFor: (actor) => this.#card.halvesFirstAttack(actor),
		});
		if (!plan.hasTargets) return true;
		// A pending banked reduction is spent by clicking Apply even when it
		// absorbs the attack entirely, so the button must stay live for it.
		return (
			plan.applicableTargets.length > 0 ||
			plan.bankedReductionActors.length > 0 ||
			this.critSaversAtZero(plan).length > 0
		);
	}

	/**
	 * Per damage component, what a single target takes and why. Null when the card has no
	 * applicable damage (healing, condition or save-gated cards) or the target has no actor.
	 */
	breakdown(targetUuid: string): TargetDamageBreakdown | null {
		if (!this.#card.isActivationCard()) return null;

		const damageRolls = packetsFor(this.packets(), targetUuid);
		if (damageRolls.length < 1) return null;

		const tokenDocument = fromUuidSync(targetUuid) as TokenDocument | null;
		const actor = tokenDocument?.actor as Actor.Implementation | null;
		if (!actor) return null;

		const system = this.#card.system();
		const defend = defendEffectsOf(system).get(targetUuid);
		const maximize = areaMaximizeOf(system, this.#card.attacker())?.(actor);
		const packets = maximize ? maximizedPackets(damageRolls) : damageRolls;
		const { components, total } = resolveDamageForActor(actor, packets, {
			defend,
			firstAttackHalve: this.#card.halvesFirstAttack(actor),
		});
		if (noDamageTargetsOf(system).has(targetUuid) || defend?.zero) {
			return {
				total: 0,
				components: components.map((component) => ({
					...component,
					adjustedDamage: 0,
					modifiers: [],
				})),
			};
		}
		return { components, total };
	}

	/**
	 * What this card's damage removes from a token's actor with a Defend of `defend` (armor, or
	 * the full effect). The token does not have to be a target yet: an Interpose makes the hero
	 * the new target.
	 */
	preview(tokenUuid: string, defend: DefendDamage = 0): number | null {
		if (!this.#card.isActivationCard()) return null;
		const packets = packetsFor(this.packets(), tokenUuid);
		if (packets.length < 1) return null;
		const actor = (fromUuidSync(tokenUuid) as TokenDocument | null)?.actor as
			| Actor.Implementation
			| null
			| undefined;
		if (!actor) return null;
		if (noDamageTargetsOf(this.#card.system()).has(tokenUuid)) return 0;
		if (typeof defend !== 'number' && defend.zero) return 0;
		return resolveDamageForActor(actor, packets, {
			defend,
			firstAttackHalve: this.#card.halvesFirstAttack(actor),
		}).total;
	}

	/**
	 * The damage of an outcome that the user takes, while the card shows that outcome: what it
	 * deals after the user's defenses (null without the user's token), what it dealt once taken,
	 * whether this client may click, and whether a result to keep makes it wait. Taking damage is
	 * not an attack: no Defend and no area maximize.
	 */
	userDamage(nodeId: string): UserDamageState | null {
		if (!this.#card.isActivationCard()) return null;
		const packets = this.userPackets(nodeId);
		if (packets.length < 1) return null;
		const { actor } = this.#card.user();
		const speaker = this.#card.attacker() as { name?: string | null } | null;
		return {
			amount: actor ? this.userDamageOn(actor, packets).total : null,
			taken: this.#card.userDamageTaken(nodeId)?.amount ?? null,
			userName: actor?.name ?? speaker?.name ?? '',
			mayTake: mayActHere((actor ?? speaker) as never),
			waits: this.#card.pendingKeep(),
		};
	}

	/** The user's damage from these packets. */
	userDamageOn(actor: Actor.Implementation, packets: DamagePacket[]): ResolvedDamageForActor {
		return resolveDamageForActor(actor, packets, {
			firstAttackHalve: this.#card.halvesFirstAttack(actor),
		});
	}

	/** What a click would deal to the creature, or null when nothing can be dealt. */
	latchedMiss(creatureUuid: string): number | null {
		if (!this.#card.isActivationCard()) return null;
		return this.missedOn(creatureUuid)?.total ?? null;
	}

	/**
	 * A missed attack as a hit on this creature: its defenses read the same damage. It is not an
	 * attack on that creature: no Defend and no area maximize.
	 */
	missedOn(creatureUuid: string): (ResolvedDamageForActor & { actor: HpMutableActor }) | null {
		const actor = fromUuidSync(creatureUuid) as HpMutableActor | null;
		if (!actor) return null;
		const packets = this.#collect()
			.filter(({ value }) => Number.isFinite(value) && value > 0)
			.map(({ value, options }) => ({
				value,
				options: {
					...options,
					outcome: options.outcome === 'noDamage' ? ('fullDamage' as const) : options.outcome,
				},
			}));
		return packets.length > 0 ? { ...resolveDamageForActor(actor, packets), actor } : null;
	}

	/** These packets after the creature's defenses: for damage that goes on from this card. */
	afterDefenses(
		actor: Actor.Implementation,
		packets: DamagePacket[],
		options?: { availableBank?: number },
	): ResolvedDamageForActor {
		return resolveDamageForActor(actor, packets, options);
	}

	/**
	 * The damage rolls on the card that carry an Apply Damage action: the top-level `damage` and
	 * `damageOutcome` nodes for the resolved hit, miss or crit. Save-gated damage is left out,
	 * because each target's outcome is unknown until it rolls its save.
	 */
	#collect({ userNodeId }: { userNodeId?: string } = {}): DamagePacket[] {
		const entries: DamagePacket[] = [];
		const system = this.#card.system();
		if (this.#card.isMinionGroupAttack()) {
			const total = Math.max(0, Math.floor(Number(system.totalDamage ?? 0)));
			return [{ value: total, options: { outcome: total > 0 ? 'fullDamage' : 'noDamage' } }];
		}
		const isMiss = system.isMiss === true;

		for (const group of this.#card.effectNodes()) {
			for (const node of group) {
				if (node.type !== 'damage' && node.type !== 'damageOutcome') continue;
				const forUser =
					node.type === 'damageOutcome' && (node as DamageOutcomeNode).recipient === 'self';
				if (!userNodeId && forUser) continue;
				if (userNodeId && (!forUser || node.id !== userNodeId)) continue;

				const roll = (node as { roll?: Record<string, unknown> }).roll;
				if (!roll || typeof roll.class !== 'string') continue;

				const outcome: DamageApplyOutcome =
					node.type === 'damageOutcome'
						? (node as DamageOutcomeNode).outcome
						: isMiss
							? 'noDamage'
							: 'fullDamage';

				const { forTarget, sharesAttackRoll } = node as {
					forTarget?: string;
					sharesAttackRoll?: boolean;
				};
				const nodeMultiplier = (node as { damageMultiplier?: number }).damageMultiplier ?? 1;
				const multiplier = (outcome === 'halfDamage' ? 0.5 : 1) * nodeMultiplier;
				const rollTotal = Number(roll.total ?? 0);
				const value = Math.ceil((Number.isFinite(rollTotal) ? rollTotal : 0) * multiplier);

				entries.push({
					value,
					options: {
						damageType: (node as { damageType?: string }).damageType,
						ignoreArmor: (node as { ignoreArmor?: boolean }).ignoreArmor,
						...lowerArmorStepsOf(node),
						...((node as { modifierOnly?: boolean }).modifierOnly ? { modifierOnly: true } : {}),
						outcome,
						...(nodeMultiplier !== 1 ? { damageMultiplier: nodeMultiplier } : {}),
						roll: (sharesAttackRoll
							? { ...roll, isCritical: system.isCritical === true }
							: roll) as unknown as DamageRoll.SerializedData,
						isCritical:
							typeof roll.isCritical === 'boolean'
								? roll.isCritical
								: sharesAttackRoll
									? system.isCritical === true
									: undefined,
						attackIsCritical: system.isCritical === true,
						...(forTarget ? { forTarget } : {}),
					},
				});
			}
		}

		return entries;
	}
}

function removesHp(packets: DamagePacket[]): DamagePacket[] {
	return packets.filter(
		({ value, options }) => options.outcome !== 'noDamage' && Number.isFinite(value) && value > 0,
	);
}
