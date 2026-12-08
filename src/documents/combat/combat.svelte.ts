import { createSubscriber } from 'svelte/reactivity';
import type { ActorRollOptions } from '#documents/actor/actorInterfaces.ts';
import type { NimbleCombatant } from '#documents/combatant/combatant.svelte.js';
import { systemHookName } from '#system';
import type { TurnPlace } from '#types/cardEvent.d.ts';
import type { ConditionRollMode } from '#types/conditionRollMode.d.ts';
import { requestSetActiveCombatTurn } from '#utils/combat/combatTurnActions.js';
import { initiativeRollLock } from '#utils/combat/initiativeRollLock.js';
import { isCombatantDead } from '#utils/combat/isCombatantDead.js';
import { queueCombatantMutationWithFreshDocument } from '#utils/combat/queueCombatantMutationWithFreshDocument.js';
import {
	getHeroicReactionUsageState,
	isSoftBlockedReason,
} from '#utils/incomingReactions/getHeroicReactionUsageState.js';
import {
	canOwnerUseHeroicReaction,
	getAllHeroicReactionAvailabilityUpdate,
	getHeroicReactionAvailability,
	getHeroicReactionAvailabilityUpdate,
	HEROIC_REACTIONS,
	type HeroicReactionKey,
} from '#utils/incomingReactions/heroicActions.js';
import resolveHeroicReactionActionCost from '#utils/incomingReactions/resolveHeroicReactionActionCost.js';
import { getMinionGroupId, getMinionGroupSummaries } from '#utils/minions/minionGrouping.js';
import {
	isActionTrackingAutomationEnabled,
	isCombatConvenienceAutomationEnabled,
	isMovementTrackingAutomationEnabled,
} from '../../settings/automationSettings.js';
import {
	buildCharacterTurnRefillUpdate,
	getCombatantManualSortValue,
	getCombatantResetActions,
} from './combatantSystem.js';
import { getCombatantCurrentActions, logMinionGroupingCombat } from './combatCommon.js';
import { rollInitiativeForCombatant, withInitiativeRollId } from './combatInitiative.js';
import { performMinionGroupAttack } from './combatMinionAttacks.js';
import {
	assignNcsTemporaryGroupFromAttackMembers,
	dissolveRoundBoundaryMinionGroups,
} from './combatMinionGroups.js';
import {
	applyGmSort,
	applyOwnerSort,
	resolveDropContext,
	sortCombatants,
} from './combatSorting.js';
import { expandLegendaryTurns, normalizeMinionTurns } from './combatTurns.js';
import type {
	InitiativeRollOutcome,
	MinionGroupAttackParams,
	MinionGroupAttackResult,
	TurnIdentity,
} from './combatTypes.js';
import {
	buildExpandedTurnIdentityUpdate,
	getExpandedTurnIdentityHint,
	getPersistedExpandedTurnIdentity,
	setExpandedTurnIdentityHint,
} from './expandedTurnIdentityStore.js';

type CombatWithTurnIdentityHint = Combat & {
	_nimbleExpandedTurnIdentity?: TurnIdentity | null;
};

type ActorWithCurrentSceneTokens = Actor.Implementation & {
	getActiveTokens?: (linked?: boolean, document?: boolean) => TokenDocument[];
	isToken?: boolean;
	token?: TokenDocument | null;
};

function getCombatantSceneId(combatant: Combatant.Implementation): string | null {
	return combatant.sceneId ?? combatant.token?.parent?.id ?? null;
}

function isCombatantInScene(combatant: Combatant.Implementation, sceneId: string): boolean {
	return getCombatantSceneId(combatant) === sceneId;
}

function resolveInsertedCombatantSortValue(params: {
	nextCombatant?: Combatant.Implementation | null;
	previousCombatant?: Combatant.Implementation | null;
}): number {
	const previousCombatant = params.previousCombatant ?? null;
	const nextCombatant = params.nextCombatant ?? null;

	if (previousCombatant && nextCombatant) {
		const previousSort = getCombatantManualSortValue(previousCombatant);
		const nextSort = getCombatantManualSortValue(nextCombatant);
		if (previousSort === nextSort) {
			return previousSort + 0.5;
		}
		return previousSort + (nextSort - previousSort) / 2;
	}

	if (previousCombatant) {
		return getCombatantManualSortValue(previousCombatant) + 1;
	}

	if (nextCombatant) {
		return getCombatantManualSortValue(nextCombatant) - 1;
	}

	return 0;
}

interface LockedInitiativeRollOutcome {
	combatantId: string;
	requestId: string;
	outcome: InitiativeRollOutcome;
}

interface ResolvedInitiativeRollData {
	rollFormula: string;
	rollMode: number;
	visibilityMode?: string | undefined;
	conditionRollModes?: ConditionRollMode[];
}

interface ActorWithInitiativeRollConfiguration extends Actor {
	resolveInitiativeRollData?: (
		options?: ActorRollOptions,
	) => Promise<ResolvedInitiativeRollData | null>;
	initiativeWithNoWindow?: () => ResolvedInitiativeRollData;
}

/** The place of a turn for the Nimble turn hooks: a solo monster has more than one turn in a round. */
function turnOf(context: Combat.TurnEventContext): { round: number; turn: number } {
	return { round: context.round, turn: context.turn };
}

class NimbleCombat extends Combat {
	#subscribe: ReturnType<typeof createSubscriber>;
	#expandedTurnIdentity: TurnIdentity | null = null;
	#pendingAtomicTurnIdentity: TurnIdentity | null = null;
	#didInterceptAtomicTurnStateUpdate = false;
	// The combatant that was active immediately before a forward advance, captured so
	// `_onEndTurn` can refill the correct combatant even when Foundry's own `previous`
	// turn snapshot is stale under the expanded solo-monster turn order.
	#endingTurnCombatantId: string | null = null;
	// The character combatant id whose turn-end refill has been claimed during the current
	// forward advance. Foundry dispatches turn events fire-and-forget, so `_onEndTurn` and the
	// post-advance backstop (`#ensureOutgoingCharacterRefilled`) can interleave; whichever runs
	// first claims the id synchronously — before any await — and the other becomes a no-op.
	// Reset at the start of every turn-changing entry point (`nextTurn`, `nextRound`,
	// `previousTurn`, `previousRound`, `setActiveTurnToCombatant`) so a stale claim never
	// suppresses a later legitimate refill.
	#endingTurnRefilledCharacterId: string | null = null;
	// The combatant id whose turn-start hook has been claimed during the current turn change,
	// following the same interleaving contract as `#endingTurnRefilledCharacterId`: `_onStartTurn`
	// and the post-advance backstop (`#ensureIncomingTurnStarted`) both claim synchronously, and
	// only the winner emits. Reset at the start of every turn-changing entry point so a stale
	// claim never suppresses a later legitimate emission.
	#turnStartedCombatantId: string | null = null;
	// The combatant whose movement history the turn-start backstop cleared. A late
	// `_clearMovementHistoryOnStartTurn` for the same combatant consumes it instead of
	// clearing twice. Reset with `#turnStartedCombatantId`.
	#backstopClearedHistoryCombatantId: string | null = null;
	#initiativeRollRequests = new Map<string, Promise<LockedInitiativeRollOutcome | null>>();

	#findActorCombatantInScene(actorId: string, sceneId: string): Combatant.Implementation | null {
		return (
			this.combatants.find(
				(combatant) => combatant.actorId === actorId && isCombatantInScene(combatant, sceneId),
			) ?? null
		);
	}

	#resolveActorTokenForCurrentScene(
		actor: Actor.Implementation,
		sceneId: string,
	): TokenDocument | null {
		const actorWithTokens = actor as ActorWithCurrentSceneTokens;

		if (actorWithTokens.isToken && actorWithTokens.token?.parent?.id === sceneId) {
			return actorWithTokens.token;
		}

		const activeTokens =
			typeof actorWithTokens.getActiveTokens === 'function'
				? actorWithTokens.getActiveTokens(true, true)
				: [];
		return activeTokens.find((token) => token.parent?.id === sceneId) ?? null;
	}

	async #getSceneCombatantsWithNormalizedSorts(
		sceneId: string,
	): Promise<Combatant.Implementation[]> {
		const orderedCombatants = this.combatants.contents
			.filter((combatant) => isCombatantInScene(combatant, sceneId))
			.sort(sortCombatants);

		const updates = orderedCombatants.reduce<Record<string, unknown>[]>(
			(accumulator, combatant, index) => {
				const combatantId = combatant.id ?? combatant._id ?? null;
				if (!combatantId) return accumulator;

				const nextSort = index + 1;
				if (getCombatantManualSortValue(combatant) === nextSort) {
					return accumulator;
				}

				accumulator.push({
					_id: combatantId,
					'system.sort': nextSort,
				});
				return accumulator;
			},
			[],
		);

		if (updates.length > 0) {
			await this.updateEmbeddedDocuments('Combatant', updates);
		}

		return this.combatants.contents
			.filter((combatant) => isCombatantInScene(combatant, sceneId))
			.sort(sortCombatants);
	}

	#resolveLateJoinCharacterSortValue(sceneCombatants: Combatant.Implementation[]): number {
		let lastAliveCharacterIndex = -1;

		for (const [index, combatant] of sceneCombatants.entries()) {
			if (combatant.type === 'character' && !isCombatantDead(combatant)) {
				lastAliveCharacterIndex = index;
			}
		}

		if (lastAliveCharacterIndex < 0) {
			return resolveInsertedCombatantSortValue({
				nextCombatant: sceneCombatants.find((combatant) => !isCombatantDead(combatant)) ?? null,
			});
		}

		return resolveInsertedCombatantSortValue({
			previousCombatant: sceneCombatants[lastAliveCharacterIndex] ?? null,
			nextCombatant: sceneCombatants[lastAliveCharacterIndex + 1] ?? null,
		});
	}

	async ensureCharacterCombatantForActorInCurrentScene(
		actor: Actor.Implementation,
	): Promise<Combatant.Implementation | null> {
		const actorId = actor.id ?? actor._id ?? null;
		const sceneId = canvas.scene?.id ?? this.scene?.id ?? null;
		if (!actorId || !sceneId) return null;
		if (this.scene?.id && this.scene.id !== sceneId) return null;

		const existingCombatant = this.#findActorCombatantInScene(actorId, sceneId);
		if (existingCombatant) return existingCombatant;

		const sceneCombatants = await this.#getSceneCombatantsWithNormalizedSorts(sceneId);
		const token = this.#resolveActorTokenForCurrentScene(actor, sceneId);
		const createData: Record<string, unknown> = {
			type: 'character',
			actorId,
			tokenId: token?.id ?? '',
			sceneId,
			hidden: Boolean(token?.hidden),
			system: {
				sort: this.#resolveLateJoinCharacterSortValue(sceneCombatants),
			},
		};

		const createdCombatants = (await this.createEmbeddedDocuments('Combatant', [
			createData as unknown as foundry.abstract.Document.CreateDataForName<'Combatant'>,
		])) as Combatant.Implementation[] | undefined;

		return createdCombatants?.[0] ?? this.#findActorCombatantInScene(actorId, sceneId);
	}

	#readStoredExpandedTurnIdentity(): TurnIdentity | null {
		const persistedTurnIdentity = getPersistedExpandedTurnIdentity(this);
		if (persistedTurnIdentity) {
			this.#storeExpandedTurnIdentity(persistedTurnIdentity);
			return persistedTurnIdentity;
		}
		const hintedTurnIdentity = getExpandedTurnIdentityHint(this.id ?? null);
		if (hintedTurnIdentity) {
			this.#storeExpandedTurnIdentity(hintedTurnIdentity);
		}
		return hintedTurnIdentity;
	}

	#storeExpandedTurnIdentity(turnIdentity: TurnIdentity | null): void {
		this.#expandedTurnIdentity = turnIdentity;
		(this as CombatWithTurnIdentityHint)._nimbleExpandedTurnIdentity = turnIdentity;
		setExpandedTurnIdentityHint(this.id ?? null, turnIdentity);
	}

	#resolveTurnIdentityAtIndex(
		turns: Combatant.Implementation[],
		turnIndex: number | null,
	): TurnIdentity | null {
		if (
			!Number.isInteger(turnIndex) ||
			turnIndex == null ||
			turnIndex < 0 ||
			turnIndex >= turns.length
		) {
			return null;
		}
		const combatantId = turns[turnIndex]?.id ?? '';
		if (!combatantId) return null;
		return {
			combatantId,
			occurrence: this.#getCombatantOccurrenceAtIndex(turns, combatantId, turnIndex),
		};
	}

	#resolveCurrentTurnIdentity(
		turns: Combatant.Implementation[] = this.turns,
		fallbackCombatantId?: string | null,
	): TurnIdentity | null {
		const storedTurnIdentity = this.#readStoredExpandedTurnIdentity();
		if (storedTurnIdentity) return storedTurnIdentity;
		if (this.#expandedTurnIdentity) return this.#expandedTurnIdentity;

		const normalizedCurrentTurn =
			typeof this.turn === 'number' && this.turn >= 0 && this.turn < turns.length
				? this.turn
				: null;
		const indexedTurnIdentity = this.#resolveTurnIdentityAtIndex(turns, normalizedCurrentTurn);
		if (indexedTurnIdentity) return indexedTurnIdentity;

		const explicitCombatantId = fallbackCombatantId ?? this.combatant?.id ?? null;

		if (explicitCombatantId) {
			return { combatantId: explicitCombatantId, occurrence: null };
		}

		return null;
	}

	#resolveNextTurnIdentity(turns: Combatant.Implementation[] = this.turns): TurnIdentity | null {
		if (turns.length < 1) return null;
		const normalizedCurrentTurn =
			typeof this.turn === 'number' && this.turn >= 0 && this.turn < turns.length ? this.turn : 0;
		const nextTurnIndex = (normalizedCurrentTurn + 1) % turns.length;
		return this.#resolveTurnIdentityAtIndex(turns, nextTurnIndex);
	}

	#resolvePreviousTurnIdentity(
		turns: Combatant.Implementation[] = this.turns,
	): TurnIdentity | null {
		if (turns.length < 1) return null;
		const normalizedCurrentTurn =
			typeof this.turn === 'number' && this.turn >= 0 && this.turn < turns.length ? this.turn : 0;
		const previousTurnIndex = (normalizedCurrentTurn - 1 + turns.length) % turns.length;
		return this.#resolveTurnIdentityAtIndex(turns, previousTurnIndex);
	}

	#findTurnIndexByIdentity(
		turns: Combatant.Implementation[],
		turnIdentity: TurnIdentity | null,
	): number {
		if (!turnIdentity?.combatantId) return -1;
		return this.#findTurnIndexByOccurrence(
			turns,
			turnIdentity.combatantId,
			turnIdentity.occurrence,
		);
	}

	#buildAtomicTurnStateUpdate(updateData: Record<string, unknown> = {}): Record<string, unknown> {
		const shouldAugmentTurnState =
			this.#pendingAtomicTurnIdentity !== null || 'turn' in updateData || 'round' in updateData;
		if (!shouldAugmentTurnState) return { ...updateData };

		const nextUpdateData = { ...updateData };
		const normalizedTurns = this.setupTurns();

		if (normalizedTurns.length < 1) {
			nextUpdateData.turn = 0;
			Object.assign(nextUpdateData, buildExpandedTurnIdentityUpdate(null));
			this.#storeExpandedTurnIdentity(null);
			return nextUpdateData;
		}

		const requestedTurnIdentity =
			this.#pendingAtomicTurnIdentity &&
			this.#findTurnIndexByIdentity(normalizedTurns, this.#pendingAtomicTurnIdentity) >= 0
				? this.#pendingAtomicTurnIdentity
				: null;
		const fallbackTurn = Number.isInteger(nextUpdateData.turn)
			? Number(nextUpdateData.turn)
			: Number.isInteger(this.turn)
				? Number(this.turn)
				: 0;
		const fallbackTurnIndex = Math.min(Math.max(fallbackTurn, 0), normalizedTurns.length - 1);
		const targetTurnIndex =
			requestedTurnIdentity == null
				? fallbackTurnIndex
				: this.#findTurnIndexByIdentity(normalizedTurns, requestedTurnIdentity);
		const persistedTurnIdentity =
			this.#resolveTurnIdentityAtIndex(normalizedTurns, targetTurnIndex) ?? requestedTurnIdentity;

		nextUpdateData.turn = targetTurnIndex;
		Object.assign(nextUpdateData, buildExpandedTurnIdentityUpdate(persistedTurnIdentity));
		this.#storeExpandedTurnIdentity(persistedTurnIdentity);
		return nextUpdateData;
	}

	async #runAtomicTurnStateOperation<T>(
		preferredTurnIdentity: TurnIdentity | null,
		operation: () => Promise<T>,
	): Promise<{ intercepted: boolean; result: T }> {
		const previousPendingTurnIdentity = this.#pendingAtomicTurnIdentity;
		const previousInterceptedState = this.#didInterceptAtomicTurnStateUpdate;
		this.#pendingAtomicTurnIdentity = preferredTurnIdentity;
		this.#didInterceptAtomicTurnStateUpdate = false;
		try {
			const result = await operation();
			return {
				intercepted: this.#didInterceptAtomicTurnStateUpdate,
				result,
			};
		} finally {
			this.#pendingAtomicTurnIdentity = previousPendingTurnIdentity;
			this.#didInterceptAtomicTurnStateUpdate = previousInterceptedState;
		}
	}

	async #persistAtomicTurnState(updateData: Record<string, unknown> = {}): Promise<void> {
		const nextUpdateData = this.#buildAtomicTurnStateUpdate(updateData);
		if (Object.keys(nextUpdateData).length < 1) return;
		await this.update(nextUpdateData);
	}

	async #syncTurnToCombatant(
		combatantIdOrIdentity: string | TurnIdentity | null | undefined,
		options: { persist?: boolean } = {},
	): Promise<void> {
		const turnIdentity =
			typeof combatantIdOrIdentity === 'string'
				? { combatantId: combatantIdOrIdentity, occurrence: null }
				: (combatantIdOrIdentity ?? null);
		if (!turnIdentity?.combatantId) return;

		const nextTurnIndex = this.#findTurnIndexByIdentity(this.turns, turnIdentity);
		if (nextTurnIndex < 0) return;
		const normalizedCurrentTurn = Number.isInteger(this.turn) ? Number(this.turn) : 0;
		if (nextTurnIndex === normalizedCurrentTurn) return;

		// Keep local state consistent immediately; persist for GM-driven operations.
		this.turn = nextTurnIndex;
		this.#storeExpandedTurnIdentity(
			this.#resolveTurnIdentityAtIndex(this.turns, nextTurnIndex) ?? turnIdentity,
		);
		if (options.persist === false) return;
		await this.#persistAtomicTurnState({ turn: nextTurnIndex });
	}

	#getCombatantOccurrenceAtIndex(
		turns: Combatant.Implementation[],
		combatantId: string,
		inclusiveIndex: number,
	): number {
		let occurrence = -1;
		for (let index = 0; index <= inclusiveIndex && index < turns.length; index += 1) {
			if ((turns[index]?.id ?? '') === combatantId) occurrence += 1;
		}
		return occurrence;
	}

	#findTurnIndexByOccurrence(
		turns: Combatant.Implementation[],
		combatantId: string,
		desiredOccurrence: number | null,
	): number {
		let occurrence = -1;
		for (const [index, turnCombatant] of turns.entries()) {
			if ((turnCombatant?.id ?? '') !== combatantId) continue;
			occurrence += 1;
			if (desiredOccurrence === null || occurrence === desiredOccurrence) return index;
		}
		return -1;
	}

	#syncTurnIndexWithAliveTurns(options: { preferredTurnIdentity?: TurnIdentity | null } = {}) {
		const currentTurnIdentity =
			options.preferredTurnIdentity ?? this.#resolveCurrentTurnIdentity(this.turns);
		const aliveTurns = this.setupTurns();
		this.turns = aliveTurns;

		if (aliveTurns.length === 0) {
			this.turn = 0;
			this.#storeExpandedTurnIdentity(null);
			return;
		}

		if (currentTurnIdentity?.combatantId) {
			const matchedIndex = this.#findTurnIndexByIdentity(aliveTurns, currentTurnIdentity);
			if (matchedIndex >= 0) {
				this.turn = matchedIndex;
				this.#storeExpandedTurnIdentity(
					this.#resolveTurnIdentityAtIndex(aliveTurns, matchedIndex) ?? currentTurnIdentity,
				);
				return;
			}
		}

		const currentTurn = Number.isInteger(this.turn) ? Number(this.turn) : 0;
		this.turn = Math.min(Math.max(currentTurn, 0), aliveTurns.length - 1);
		this.#storeExpandedTurnIdentity(this.#resolveTurnIdentityAtIndex(aliveTurns, this.turn));
	}

	#getNonCharacterTurnResetTargets(
		combatant: Combatant.Implementation | null,
	): Combatant.Implementation[] {
		if (!combatant || combatant.type === 'character') return [];

		const groupId = getMinionGroupId(combatant);
		if (!groupId) return [combatant];

		const summary = getMinionGroupSummaries(this.combatants.contents).get(groupId);
		if (!summary?.aliveMembers.length) return [combatant];
		return summary.aliveMembers;
	}

	async #restoreNonCharacterTurnState(combatant: Combatant.Implementation | null): Promise<void> {
		const updates = this.#getNonCharacterTurnResetTargets(combatant).reduce<
			Record<string, unknown>[]
		>((accumulator, targetCombatant) => {
			const combatantId = targetCombatant.id ?? null;
			if (!combatantId) return accumulator;

			const nextActions = getCombatantResetActions(targetCombatant);
			if (getCombatantCurrentActions(targetCombatant) === nextActions) return accumulator;

			accumulator.push({
				_id: combatantId,
				'system.actions.base.current': nextActions,
			});
			return accumulator;
		}, []);
		if (updates.length < 1) return;
		await this.updateEmbeddedDocuments('Combatant', updates);
	}

	#normalizeCombatantCreateData(entry: Record<string, unknown>): {
		normalizedEntry: Record<string, unknown>;
		normalizedMinionType: boolean;
	} {
		const normalizedEntry = { ...entry };
		const normalizedMinionType = normalizedEntry.type === 'minion';
		if (normalizedMinionType) {
			normalizedEntry.type = 'npc';
		}

		const currentActions = foundry.utils.getProperty(
			normalizedEntry,
			'system.actions.base.current',
		);
		if (currentActions !== undefined && currentActions !== null) {
			return { normalizedEntry, normalizedMinionType };
		}

		const explicitMaxActions = Number(
			foundry.utils.getProperty(normalizedEntry, 'system.actions.base.max') ?? Number.NaN,
		);
		const defaultActions = normalizedEntry.type === 'character' ? 3 : 1;
		const initialActions = Number.isFinite(explicitMaxActions)
			? Math.max(0, Math.trunc(explicitMaxActions))
			: defaultActions;
		foundry.utils.setProperty(normalizedEntry, 'system.actions.base.current', initialActions);
		return { normalizedEntry, normalizedMinionType };
	}

	constructor(
		data?: Combat.CreateData,
		context?: foundry.abstract.Document.ConstructionContext<Combat.Parent>,
	) {
		super(data, context);

		this.#subscribe = createSubscriber((update) => {
			const updateCombat = Hooks.on('updateCombat', (combat) => {
				if (combat.id === this.id) update();
			});

			const combatantHooks = ['create', 'delete', 'update'].reduce(
				(hooks, hookType) => {
					const hookName = `${hookType}Combatant` as
						| 'createCombatant'
						| 'deleteCombatant'
						| 'updateCombatant';
					hooks[hookType] = Hooks.on(hookName, (combatant, _, options) => {
						if ((options as { diff?: boolean }).diff === false) return;
						if (combatant.parent?.id === this.id) update();
					});

					return hooks;
				},
				{} as Record<string, number>,
			);

			return () => {
				Hooks.off('updateCombat', updateCombat);
				Hooks.off('createCombatant', combatantHooks.create);
				Hooks.off('deleteCombatant', combatantHooks.delete);
				Hooks.off('updateCombatant', combatantHooks.update);
			};
		});
	}

	get reactive() {
		this.#subscribe();

		return this;
	}

	async #applyNpcActionResetUpdates(): Promise<void> {
		const updates = this.combatants.contents
			.filter((combatant) => combatant.type !== 'character')
			.map((combatant) => {
				return {
					_id: combatant.id,
					'system.actions.base.current': getCombatantResetActions(combatant),
				};
			});
		if (updates.length < 1) return;
		await this.updateEmbeddedDocuments('Combatant', updates);
	}

	async #refreshCharacterHeroicReactions(): Promise<void> {
		const updates = this.combatants.contents.reduce<Record<string, unknown>[]>((acc, combatant) => {
			if (combatant.type !== 'character' || !combatant.id) return acc;
			const needsRefresh = HEROIC_REACTIONS.some(
				(reactionKey) => !getHeroicReactionAvailability(combatant, reactionKey),
			);
			if (!needsRefresh) return acc;
			acc.push({
				_id: combatant.id,
				...getAllHeroicReactionAvailabilityUpdate(true),
			});
			return acc;
		}, []);
		if (updates.length < 1) return;
		await this.updateEmbeddedDocuments('Combatant', updates);
	}

	#resolveStartCombatTurnIndex(): number {
		return 0;
	}

	override async startCombat(): Promise<this> {
		this.turns = this.setupTurns();
		const preferredStartTurnIdentity = this.#resolveTurnIdentityAtIndex(
			this.turns,
			this.#resolveStartCombatTurnIndex(),
		);
		const { intercepted, result } = await this.#runAtomicTurnStateOperation(
			preferredStartTurnIdentity,
			async () => (await super.startCombat()) as this,
		);

		const sceneId = this.scene?.id;
		const unrolledCharacterIds =
			sceneId == null
				? []
				: this.combatants
						.filter(
							(combatant) =>
								combatant.initiative === null &&
								combatant.type === 'character' &&
								combatant.sceneId === sceneId,
						)
						.map((combatant) => combatant.id)
						.filter((combatantId): combatantId is string => combatantId != null);

		if (unrolledCharacterIds.length > 0 && isCombatConvenienceAutomationEnabled()) {
			await this.rollInitiative(unrolledCharacterIds, { updateTurn: false });
		}

		await this.#applyNpcActionResetUpdates();
		await this.#refreshCharacterHeroicReactions();

		if (preferredStartTurnIdentity) {
			this.#syncTurnIndexWithAliveTurns({ preferredTurnIdentity: preferredStartTurnIdentity });
		} else {
			this.#syncTurnIndexWithAliveTurns();
		}
		if (!intercepted && this.turns.length > 0) {
			await this.#persistAtomicTurnState({ turn: this.turn });
		}

		return result;
	}

	override async createEmbeddedDocuments<EmbeddedName extends Combat.Embedded.Name>(
		embeddedName: EmbeddedName,
		data: foundry.abstract.Document.CreateDataForName<EmbeddedName>[],
		operation?: foundry.abstract.Document.Database.CreateDocumentsOperationForName<EmbeddedName>,
	): Promise<foundry.abstract.Document.StoredForName<EmbeddedName>[]> {
		let normalizedData = data;

		if (embeddedName === 'Combatant' && Array.isArray(data)) {
			let normalizedCount = 0;
			normalizedData = data.map((entry) => {
				if (!entry || typeof entry !== 'object') return entry;
				const { normalizedEntry, normalizedMinionType } = this.#normalizeCombatantCreateData(
					entry as Record<string, unknown>,
				);
				if (normalizedMinionType) {
					normalizedCount += 1;
				}
				return normalizedEntry;
			}) as foundry.abstract.Document.CreateDataForName<EmbeddedName>[];

			if (normalizedCount > 0) {
				logMinionGroupingCombat('normalized invalid combatant create type from minion to npc', {
					combatId: this.id ?? null,
					normalizedCount,
				});
			}
		}

		return super.createEmbeddedDocuments(embeddedName, normalizedData, operation);
	}

	override async _onStartTurn(
		combatant: Combatant.Implementation,
		context: Combat.TurnEventContext,
	) {
		// Foundry dispatches turn events for every turn in the advanced interval, including
		// combatants who were merely jumped over (`context.skipped`). Only the actual incoming
		// turn may claim and emit; the boundary combatant arrives in the same interval with
		// `skipped: false`.
		//
		// Claim synchronously — before any await — because Foundry dispatches turn events
		// fire-and-forget, so `nextTurn`'s backstop can run interleaved with this method.
		// Whoever claims the id first emits the hook; the other becomes a no-op.
		const claimed = !context.skipped && this.#claimTurnStart(combatant);

		await super._onStartTurn(combatant, context);

		if (claimed) this.#emitTurnStart(combatant, context);
	}

	/**
	 * Take ownership of the turn-start emission for a combatant, returning false when it has
	 * already been claimed during the current turn change. Callers must invoke this before
	 * awaiting anything so the two emission paths can never both fire.
	 */
	#claimTurnStart(combatant: Combatant.Implementation | null): boolean {
		const combatantId = combatant?.id ?? null;
		if (combatantId === null) return true;
		if (this.#turnStartedCombatantId === combatantId) return false;
		this.#turnStartedCombatantId = combatantId;
		return true;
	}

	/**
	 * Emit the Nimble turn-start hook. Foundry dispatches turn events on the active GM's
	 * client only, so this fires exactly once per turn start across all connected clients:
	 * the turn-start counterpart of `nimbleCombatTurnEnd`. Consumed by the dice/charge pool
	 * turn triggers.
	 */
	#emitTurnStart(combatant: Combatant.Implementation, context?: Combat.TurnEventContext): void {
		// @ts-expect-error Custom hook
		Hooks.call('nimbleCombatTurnStart', combatant, context ? turnOf(context) : undefined);
	}

	/**
	 * Guarantee the incoming combatant's turn-start hook fires even when Foundry never called
	 * `_onStartTurn` for them. Under the expanded solo-monster turn order, Foundry's cached turn
	 * history can desync from our directly-resynced turn index, so its turn-event dispatcher
	 * computes an empty interval and skips the turn events for that boundary entirely — which
	 * would silently drop every `onTurnStart` pool refill and charge recovery. This backstops
	 * that case; it is a no-op when `_onStartTurn` already ran.
	 *
	 * The skipped turn start also skips `_clearMovementHistoryOnStartTurn`, so the incoming
	 * movement history is cleared here too. Only the active GM clears, as in core, because
	 * the tokens of other combatants may not be writable by the user who advanced the turn.
	 */
	async #ensureIncomingTurnStarted(combatant: Combatant.Implementation | null): Promise<void> {
		if (!combatant) return;
		if (!this.#claimTurnStart(combatant)) return;
		this.#emitTurnStart(combatant, {
			round: Number(this.round) || 0,
			turn: Number(this.turn) || 0,
			skipped: false,
		} as Combat.TurnEventContext);

		if (!isMovementTrackingAutomationEnabled() || !game.user?.isActiveGM) return;
		this.#backstopClearedHistoryCombatantId = combatant.id ?? null;
		await this.clearMovementHistories(this.#getMovementHistoryClearTargets(combatant));
	}

	override async _onEndTurn(combatant: Combatant.Implementation, context: Combat.TurnEventContext) {
		// Foundry dispatches turn events for every turn in the advanced interval, including
		// combatants who were merely jumped over (`context.skipped`). Skipped turns never took
		// place, so they must not trigger refills or the end-of-turn hook; the actual outgoing
		// combatant arrives in the same interval with `skipped: false`.
		if (context.skipped) {
			await super._onEndTurn(combatant, context);
			return;
		}

		// Under the expanded solo-monster turn order, Foundry derives `combatant` from its
		// own `previous` turn snapshot, which our direct turn-index resync can leave pointing
		// at the wrong combatant — so a hero ending their turn might not get refilled, or a
		// hero who hasn't acted yet might be refilled early. Prefer the combatant we captured
		// as active immediately before advancing; fall back to Foundry's value when we have no
		// capture (e.g. drag-drop or a direct `_onEndTurn` call).
		const capturedCombatant = this.#endingTurnCombatantId
			? this.combatants.get(this.#endingTurnCombatantId)
			: null;
		const endingCombatant = capturedCombatant ?? combatant;

		// Claim the refill synchronously — before any await — because Foundry dispatches turn
		// events fire-and-forget, so `nextTurn`'s backstop can run interleaved with this method.
		// Whoever claims the id first performs the refill; the other becomes a no-op.
		const endingCombatantId = endingCombatant.id ?? null;
		let shouldRefillCharacter = false;
		if (endingCombatant.type === 'character') {
			shouldRefillCharacter =
				endingCombatantId === null || this.#endingTurnRefilledCharacterId !== endingCombatantId;
			if (shouldRefillCharacter && endingCombatantId) {
				this.#endingTurnRefilledCharacterId = endingCombatantId;
			}
		}

		await super._onEndTurn(combatant, context);

		if (endingCombatant.type === 'character') {
			if (shouldRefillCharacter) {
				await this.#applyCharacterTurnEndRefill(endingCombatant, turnOf(context));
			}
		} else {
			// @ts-expect-error Custom hook
			Hooks.call('nimbleCombatTurnEnd', endingCombatant, turnOf(context));
		}
	}

	/**
	 * Refill an outgoing character's turn-end state: fire the Nimble end-of-turn hook (charge-pool
	 * recovery, etc.), reset base actions to max (capped by Dying, adjusted by any pending action
	 * delta), clear additional actions, and restore heroic reactions. Callers claim
	 * `#endingTurnRefilledCharacterId` synchronously before invoking this so a single forward
	 * advance never refills — or fires the hook for — the same hero twice.
	 */
	async #applyCharacterTurnEndRefill(
		combatant: Combatant.Implementation,
		place: TurnPlace,
	): Promise<void> {
		if (combatant.type !== 'character') return;

		// @ts-expect-error Custom hook
		Hooks.call('nimbleCombatTurnEnd', combatant, place);

		await combatant.update(buildCharacterTurnRefillUpdate(combatant));
	}

	/**
	 * Guarantee the hero whose turn just ended is refilled even when Foundry never fired
	 * `_onEndTurn` for them. Under the expanded solo-monster turn order, Foundry's cached turn
	 * history can desync from our directly-resynced turn index, so its turn-event dispatcher
	 * computes an empty interval and skips the outgoing hero's end-of-turn entirely — leaving that
	 * hero at 0 actions. This backstops that case; it is a no-op when `_onEndTurn` already ran.
	 */
	async #ensureOutgoingCharacterRefilled(
		outgoingCombatantId: string | null,
		outgoingRound: number,
	): Promise<void> {
		if (!outgoingCombatantId) return;
		if (this.#endingTurnRefilledCharacterId === outgoingCombatantId) return;
		const combatant = this.combatants.get(outgoingCombatantId);
		if (!combatant || combatant.type !== 'character') return;

		// Claim before any await so a late-dispatched `_onEndTurn` skips its own refill.
		this.#endingTurnRefilledCharacterId = outgoingCombatantId;
		await this.#applyCharacterTurnEndRefill(combatant, { round: outgoingRound });
	}

	/**
	 * Foundry clears every combatant's movement history when any turn starts. Nimble
	 * counts Spaces Moved This Turn until the mover's own turn begins, so only the
	 * incoming combatant is cleared. Skipped turns never took place, so they clear nothing.
	 */
	protected override async _clearMovementHistoryOnStartTurn(
		combatant: Combatant.Implementation,
		context: Combat.TurnEventContext,
	) {
		if (!isMovementTrackingAutomationEnabled()) {
			return super._clearMovementHistoryOnStartTurn(combatant, context);
		}
		if (context.skipped) return;
		if (combatant.id && this.#backstopClearedHistoryCombatantId === combatant.id) {
			this.#backstopClearedHistoryCombatantId = null;
			return;
		}
		await this.clearMovementHistories(this.#getMovementHistoryClearTargets(combatant));
	}

	/**
	 * A minion group takes one turn through its leader, so the whole group's movement
	 * history is cleared with it.
	 */
	#getMovementHistoryClearTargets(combatant: Combatant.Implementation): Combatant.Implementation[] {
		const groupId = getMinionGroupId(combatant);
		if (!groupId) return [combatant];

		const summary = getMinionGroupSummaries(this.combatants.contents).get(groupId);
		if (!summary?.members.length) return [combatant];
		return summary.members;
	}

	/** Emits `nimbleCombatRoundStart` with the round, on the active GM only, as core runs it. */
	override async _onStartRound(context: Combat.RoundEventContext) {
		// @ts-expect-error Custom hook
		Hooks.call('nimbleCombatRoundStart', this, { round: context?.round ?? this.round });
	}

	override async _onEndRound(context: Combat.RoundEventContext) {
		// Reset only non-character combatants' actions at end of round.
		await this.#applyNpcActionResetUpdates();

		// @ts-expect-error Custom hook
		Hooks.call('nimbleCombatRoundEnd', this, { round: context?.round ?? this.round });

		await dissolveRoundBoundaryMinionGroups({
			combat: this as Combat,
			resolveCurrentTurnIdentity: () => this.#resolveCurrentTurnIdentity(),
			syncTurnToCombatant: (combatantIdOrIdentity, options) =>
				this.#syncTurnToCombatant(combatantIdOrIdentity, options),
		});
	}

	async updateCombatant(
		combatantID: string,
		updates: Record<string, any>,
	): Promise<NimbleCombatant | undefined> {
		const combatant = this.combatants.get(combatantID) as NimbleCombatant | null;

		if (!combatant) {
			console.error(
				`Attempted to update combatant with id ${combatantID}, but the combatant could not be found.`,
			);
			return undefined;
		}

		return combatant.update(updates);
	}

	async useHeroicReactions(
		combatantId: string,
		reactionKeys: HeroicReactionKey[],
		options?: { force?: boolean },
	): Promise<boolean> {
		if (!combatantId || reactionKeys.length < 1) return false;

		const changed =
			(await queueCombatantMutationWithFreshDocument({
				combat: this as Combat,
				combatantId,
				mutation: async (combatant) => {
					if (combatant.parent?.id !== this.id) return false;
					if (combatant.type !== 'character') return false;

					const usageState = getHeroicReactionUsageState({
						combat: this as Combat,
						combatant,
						reactionKeys,
					});

					const canForceUsage =
						options?.force === true && isSoftBlockedReason(usageState.blockedReason);

					if (!usageState.canUse && !canForceUsage) {
						return false;
					}

					const reactionAvailabilityUpdate: Record<string, unknown> = { _id: combatantId };
					if (isActionTrackingAutomationEnabled()) {
						reactionAvailabilityUpdate['system.actions.base.current'] = Math.max(
							0,
							usageState.currentActions - usageState.requiredActions,
						);
					}

					for (const reactionKey of usageState.reactionKeys) {
						Object.assign(
							reactionAvailabilityUpdate,
							getHeroicReactionAvailabilityUpdate(reactionKey, false),
						);
					}

					await this.updateEmbeddedDocuments('Combatant', [reactionAvailabilityUpdate]);
					return true;
				},
			})) ?? false;

		return changed;
	}

	async toggleHeroicReactionAvailability(
		combatantId: string,
		reactionKey: HeroicReactionKey,
	): Promise<boolean> {
		if (!combatantId) return false;

		const changed =
			(await queueCombatantMutationWithFreshDocument({
				combat: this as Combat,
				combatantId,
				mutation: async (combatant) => {
					if (combatant.parent?.id !== this.id) return false;
					if (combatant.type !== 'character') return false;
					if (isCombatantDead(combatant)) return false;

					const currentlyAvailable = getHeroicReactionAvailability(combatant, reactionKey);
					const canAdministerSpentReaction = Boolean(game.user?.isGM);
					const canSpendAvailableReaction = Boolean(
						game.user?.isGM || (canOwnerUseHeroicReaction(reactionKey) && combatant.actor?.isOwner),
					);
					if (!currentlyAvailable) {
						if (!canAdministerSpentReaction) return false;
						await this.updateEmbeddedDocuments('Combatant', [
							{
								_id: combatantId,
								...getHeroicReactionAvailabilityUpdate(reactionKey, true),
							},
						]);
						return true;
					}

					if (!canSpendAvailableReaction) return false;
					const trackActions = isActionTrackingAutomationEnabled();
					const currentActions = getCombatantCurrentActions(combatant);
					const reactionCost = resolveHeroicReactionActionCost(
						combatant.actor as unknown as Parameters<typeof resolveHeroicReactionActionCost>[0],
						[reactionKey],
					);
					if (!game.user?.isGM) {
						if ((this.round ?? 0) < 1) return false;
						if ((this.combatant?.id ?? null) === combatantId) return false;
						if (trackActions && currentActions < reactionCost) return false;
					}

					const reactionAvailabilityUpdate = {
						_id: combatantId,
						...getHeroicReactionAvailabilityUpdate(reactionKey, false),
					} as Record<string, unknown>;
					if (!game.user?.isGM && trackActions) {
						reactionAvailabilityUpdate['system.actions.base.current'] = Math.max(
							0,
							currentActions - reactionCost,
						);
					}

					await this.updateEmbeddedDocuments('Combatant', [reactionAvailabilityUpdate]);
					return true;
				},
			})) ?? false;

		return changed;
	}

	async performMinionGroupAttack(
		params: MinionGroupAttackParams,
	): Promise<MinionGroupAttackResult> {
		return performMinionGroupAttack({
			combat: this as Combat,
			attackParams: params,
			assignNcsTemporaryGroupFromAttackMembers: (memberCombatantIds) =>
				assignNcsTemporaryGroupFromAttackMembers({
					combat: this as Combat,
					turns: this.turns,
					memberCombatantIds,
					resolveCurrentTurnIdentity: () => this.#resolveCurrentTurnIdentity(),
					syncTurnToCombatant: (combatantIdOrIdentity, options) =>
						this.#syncTurnToCombatant(combatantIdOrIdentity, options),
				}),
		});
	}

	async #acquireInitiativeRollLock(
		combatantId: string,
		lockData: ReturnType<typeof initiativeRollLock.create>,
	): Promise<boolean> {
		const combatant = this.combatants.get(combatantId);
		if (!combatant || combatant.initiative !== null) return false;

		const currentLock = initiativeRollLock.get(combatant);
		if (currentLock && !initiativeRollLock.isStale(currentLock)) return false;

		await this.updateEmbeddedDocuments('Combatant', [
			{
				_id: combatantId,
				[initiativeRollLock.path]: lockData,
			},
		]);

		const refreshedCombatant = this.combatants.get(combatantId);
		if (!refreshedCombatant || refreshedCombatant.initiative !== null) {
			await this.#releaseInitiativeRollLock(combatantId, lockData.requestId);
			return false;
		}

		return initiativeRollLock.matches(refreshedCombatant, lockData.requestId);
	}

	async #releaseInitiativeRollLock(combatantId: string, requestId: string): Promise<void> {
		const combatant = this.combatants.get(combatantId);
		if (!combatant || !initiativeRollLock.matches(combatant, requestId)) return;

		await this.updateEmbeddedDocuments('Combatant', [
			{
				_id: combatantId,
				[initiativeRollLock.path]: null,
			},
		]);
	}

	async #resolvePromptedInitiativeRollData(
		combatantId: string,
	): Promise<ResolvedInitiativeRollData | null | undefined> {
		const actor = this.#initiativeActor(combatantId);
		if (typeof actor?.resolveInitiativeRollData !== 'function') return undefined;
		return actor.resolveInitiativeRollData();
	}

	#initiativeActor(combatantId: string): ActorWithInitiativeRollConfiguration | null {
		return (this.combatants.get(combatantId)?.actor ??
			null) as ActorWithInitiativeRollConfiguration | null;
	}

	async #performInitiativeRollForCombatant(params: {
		combatantId: string;
		formula: string | null;
		messageOptions: ChatMessage.CreateData;
		rollIndex: number;
		combatManaUpdates: Promise<unknown>[];
		promptRollDialog: boolean;
	}): Promise<LockedInitiativeRollOutcome | null> {
		const combatant = this.combatants.get(params.combatantId);
		if (!combatant?.isOwner) return null;
		if (combatant.initiative !== null) return null;
		if (initiativeRollLock.hasActiveLock(combatant)) return null;

		const lockData = initiativeRollLock.create();
		const acquiredLock = await this.#acquireInitiativeRollLock(params.combatantId, lockData);
		if (!acquiredLock) return null;

		let shouldReleaseLock = true;
		try {
			const lockedCombatant = this.combatants.get(params.combatantId);
			if (!lockedCombatant?.isOwner) return null;
			if (lockedCombatant.initiative !== null) return null;
			if (!initiativeRollLock.matches(lockedCombatant, lockData.requestId)) return null;

			// With no window and no formula, the roll still takes the conditions that change it.
			const promptedRollData = params.promptRollDialog
				? await this.#resolvePromptedInitiativeRollData(params.combatantId)
				: params.formula
					? undefined
					: this.#initiativeActor(params.combatantId)?.initiativeWithNoWindow?.();
			if (params.promptRollDialog && promptedRollData === null) return null;

			const resolvedMessageOptions = {
				...params.messageOptions,
			} as ChatMessage.CreateData & { rollMode?: string };
			if (promptedRollData?.visibilityMode) {
				resolvedMessageOptions.rollMode = promptedRollData.visibilityMode;
			}

			const rollOutcome = await rollInitiativeForCombatant({
				combat: this as Combat,
				combatantId: params.combatantId,
				formula: promptedRollData?.rollFormula ?? params.formula,
				conditionRollModes: promptedRollData?.conditionRollModes,
				messageOptions: resolvedMessageOptions,
				rollIndex: params.rollIndex,
				combatManaUpdates: params.combatManaUpdates,
			});
			if (!rollOutcome) return null;

			rollOutcome.combatantUpdate[initiativeRollLock.path] = null;
			shouldReleaseLock = false;

			return {
				combatantId: params.combatantId,
				requestId: lockData.requestId,
				outcome: rollOutcome,
			};
		} finally {
			if (shouldReleaseLock) {
				await this.#releaseInitiativeRollLock(params.combatantId, lockData.requestId);
			}
		}
	}

	async #rollInitiativeForCombatant(params: {
		combatantId: string;
		formula: string | null;
		messageOptions: ChatMessage.CreateData;
		rollIndex: number;
		combatManaUpdates: Promise<unknown>[];
		promptRollDialog: boolean;
	}): Promise<LockedInitiativeRollOutcome | null> {
		const inFlightRequest = this.#initiativeRollRequests.get(params.combatantId);
		if (inFlightRequest) {
			await inFlightRequest;
			return null;
		}

		const request = this.#performInitiativeRollForCombatant(params);
		this.#initiativeRollRequests.set(params.combatantId, request);

		try {
			return await request;
		} finally {
			if (this.#initiativeRollRequests.get(params.combatantId) === request) {
				this.#initiativeRollRequests.delete(params.combatantId);
			}
		}
	}

	override async rollInitiative(
		ids: string | string[],
		options?: Combat.InitiativeOptions & {
			promptRollDialog?: boolean;
			rollOptions?: Record<string, unknown>;
		},
	): Promise<this> {
		const {
			formula = null,
			messageOptions = {},
			messageMode,
			promptRollDialog = false,
		} = (options ?? {}) as NonNullable<typeof options> & { messageMode?: string };

		// An explicit visibility mode travels via the messageOptions rollMode
		// entry, which buildInitiativeChatData extracts and maps for V14.
		if (messageMode) {
			(messageOptions as ChatMessage.CreateData & { rollMode?: string }).rollMode = messageMode;
		}

		// Structure Input data
		const combatantIds = [...new Set((typeof ids === 'string' ? [ids] : ids).filter(Boolean))];
		const shouldPromptRollDialog = promptRollDialog && combatantIds.length === 1;

		// Iterate over Combatants, performing an initiative roll for each
		const updates: Record<string, unknown>[] = [];
		const combatManaUpdates: Promise<unknown>[] = [];
		const messages: ChatMessage.CreateData[] = [];
		const lockedRollOutcomes: LockedInitiativeRollOutcome[] = [];

		for (const id of combatantIds) {
			const rollOutcome = await this.#rollInitiativeForCombatant({
				combatantId: id,
				formula,
				messageOptions,
				rollIndex: messages.length,
				combatManaUpdates,
				promptRollDialog: shouldPromptRollDialog,
			});
			if (!rollOutcome) continue;
			lockedRollOutcomes.push(rollOutcome);
			updates.push(rollOutcome.outcome.combatantUpdate);
			messages.push(withInitiativeRollId(rollOutcome.outcome.chatData, rollOutcome.requestId));
		}

		try {
			if (updates.length > 0) {
				await this.updateEmbeddedDocuments('Combatant', updates);
			}
		} catch (error) {
			await Promise.allSettled(
				lockedRollOutcomes.map((rollOutcome) =>
					this.#releaseInitiativeRollLock(rollOutcome.combatantId, rollOutcome.requestId),
				),
			);
			throw error;
		}

		for (const rollOutcome of lockedRollOutcomes) {
			const combatant = this.combatants.get(rollOutcome.combatantId);
			const actor = combatant?.actor;
			if (!actor) continue;
			// @ts-expect-error - nimble.initiativeRolled is a custom Nimble hook consumed by ruleEventDispatch and chargePool/dicePool triggers
			Hooks.callAll(systemHookName('initiativeRolled'), {
				actor,
				combatant,
				rollId: rollOutcome.requestId,
			});
		}

		if (combatManaUpdates.length > 0) {
			await Promise.all(combatManaUpdates);
		}

		// In Nimble, initiative sets a combatant's starting number of actions — it does not
		// determine turn order (turn order follows the manual combatant sort). Rolling initiative
		// never reorders the turn list, so there is no active-turn index to reconcile afterwards.
		// Foundry core updates `Combat#turn` here because it assumes initiative-based ordering;
		// that assumption doesn't hold, and performing the update would also fail for players, who
		// may set their own initiative but cannot write to the (GM-owned) Combat document.

		// Create multiple chat messages
		if (messages.length > 0) {
			await ChatMessage.implementation.create(messages);
		}
		return this;
	}

	override setupTurns(): Combatant.Implementation[] {
		// super.setupTurns() does `this.round++` when this.turn exceeds combatants.size, which fires
		// spuriously once expandLegendaryTurns produces a turn list longer than the combatant count.
		const savedRound = this.round;
		const savedTurn = this.turn;
		const aliveTurns = super.setupTurns().filter((combatant) => !isCombatantDead(combatant));
		if (this.round !== savedRound) this.round = savedRound;
		if (this.turn !== savedTurn) this.turn = savedTurn;
		const minionNormalizedTurns = normalizeMinionTurns(aliveTurns);
		return expandLegendaryTurns(minionNormalizedTurns);
	}

	/**
	 * Repoint the active turn to a specific combatant within the current round, without advancing
	 * the round or running turn-end cleanup. Backs the "take the turn" controls and drag-to-front
	 * reordering, where a combatant is moved ahead of the active combatant and becomes active.
	 *
	 * Returns whether the active turn actually changed.
	 */
	async setActiveTurnToCombatant(
		combatantId: string,
		options: { previousActiveCombatant?: Combatant.Implementation | null } = {},
	): Promise<boolean> {
		if (!combatantId || !this.started) return false;
		const previousActiveCombatant =
			options.previousActiveCombatant !== undefined
				? options.previousActiveCombatant
				: (this.combatant ?? null);
		this.#syncTurnIndexWithAliveTurns();
		const targetIndex = this.turns.findIndex((turn) => (turn?.id ?? '') === combatantId);
		if (targetIndex < 0) return false;
		const targetIdentity = this.#resolveTurnIdentityAtIndex(this.turns, targetIndex);
		if (!targetIdentity) return false;
		const previousTurnIndex = Number.isInteger(this.turn) ? Number(this.turn) : -1;
		// Clear any claim from a prior forward advance so a turn-end Foundry fires for the
		// outgoing combatant on this direct turn hand-off is never mistaken for a duplicate.
		this.#endingTurnRefilledCharacterId = null;
		this.#turnStartedCombatantId = null;
		this.#backstopClearedHistoryCombatantId = null;
		await this.#syncTurnToCombatant(targetIdentity);
		const changed = this.turn !== previousTurnIndex;
		if (changed) {
			await this.#endHandedOffCombatantTurnIfDepleted(previousActiveCombatant, combatantId);
		}
		return changed;
	}

	/**
	 * When the active turn is handed to a different combatant, the combatant losing the turn ends
	 * theirs as if it had run to completion — but only if they had already spent all of their
	 * actions. This refills their actions, clears additional actions, restores heroic reactions,
	 * and fires the Nimble end-of-turn hook (charge-pool recovery, etc.). A combatant who still has
	 * actions left is simply interrupted and keeps their remaining actions for when play returns.
	 */
	async #endHandedOffCombatantTurnIfDepleted(
		combatant: Combatant.Implementation | null | undefined,
		nextActiveCombatantId: string,
	): Promise<void> {
		if (!combatant || combatant.type !== 'character') return;
		const combatantId = combatant.id ?? null;
		if (!combatantId || combatantId === nextActiveCombatantId) return;
		if (getCombatantCurrentActions(combatant) !== 0) return;
		// A forward hand-off also runs Foundry's turn end, which claims this turn end first.
		if (this.#endingTurnRefilledCharacterId === combatantId) return;
		this.#endingTurnRefilledCharacterId = combatantId;

		// @ts-expect-error Custom hook
		Hooks.call('nimbleCombatTurnEnd', combatant, { round: this.round });

		await this.updateEmbeddedDocuments('Combatant', [
			{
				_id: combatantId,
				...buildCharacterTurnRefillUpdate(combatant),
			} as Record<string, unknown>,
		]);
	}

	/**
	 * Swap the active turn with another combatant: exchange the two combatants' positions in the
	 * turn order and hand the active turn to the target. Unlike {@link setActiveTurnToCombatant} —
	 * which leaves the order untouched and simply repoints the active turn — this trades the
	 * target's slot with the active combatant's slot, so the previously active combatant lands
	 * where the target used to be. Backs the "swap turns" control.
	 *
	 * Returns whether anything changed.
	 */
	async swapTurnWithActiveCombatant(combatantId: string): Promise<boolean> {
		if (!combatantId || !this.started) return false;
		this.#syncTurnIndexWithAliveTurns();

		const activeCombatant = this.combatant ?? null;
		const targetCombatant = this.combatants.get(combatantId) ?? null;
		if (!activeCombatant || !targetCombatant) return false;

		const activeCombatantId = activeCombatant.id ?? null;
		if (!activeCombatantId || activeCombatantId === combatantId) return false;
		if (isCombatantDead(activeCombatant) || isCombatantDead(targetCombatant)) return false;

		const activeSort = getCombatantManualSortValue(activeCombatant);
		const targetSort = getCombatantManualSortValue(targetCombatant);
		const sortChanged = activeSort !== targetSort;

		if (sortChanged) {
			await this.updateEmbeddedDocuments('Combatant', [
				{ _id: activeCombatantId, 'system.sort': targetSort } as Record<string, unknown>,
				{ _id: combatantId, 'system.sort': activeSort } as Record<string, unknown>,
			]);
			this.turns = this.setupTurns();
		}

		const turnChanged = await this.setActiveTurnToCombatant(combatantId, {
			previousActiveCombatant: activeCombatant,
		});
		return sortChanged || turnChanged;
	}

	override async nextTurn(): Promise<this> {
		this.#syncTurnIndexWithAliveTurns();
		const preferredNextTurnIdentity = this.#resolveNextTurnIdentity();
		// Capture the outgoing combatant before advancing so `_onEndTurn` (fired inside
		// `super.nextTurn`) refills the right one. Cleared in `finally` so it never leaks.
		this.#endingTurnCombatantId = this.combatant?.id ?? null;
		const outgoingCombatantId = this.#endingTurnCombatantId;
		const outgoingRound = this.round;
		this.#endingTurnRefilledCharacterId = null;
		this.#turnStartedCombatantId = null;
		this.#backstopClearedHistoryCombatantId = null;
		let intercepted: boolean;
		let result: this;
		try {
			({ intercepted, result } = await this.#runAtomicTurnStateOperation(
				preferredNextTurnIdentity,
				async () => (await super.nextTurn()) as this,
			));
		} finally {
			this.#endingTurnCombatantId = null;
		}
		this.#syncTurnIndexWithAliveTurns({ preferredTurnIdentity: preferredNextTurnIdentity });
		if (!intercepted) {
			await this.#persistAtomicTurnState({ turn: this.turn });
		}
		// Solo monsters take a turn after each character, but their actions are only reset
		// at end of round. Restore the incoming non-character's actions so they start each
		// of their interleaved turns with a full action pool (mirrors `previousTurn`).
		await this.#restoreNonCharacterTurnState(this.combatant ?? null);
		// Backstop: Foundry can skip `_onEndTurn` for the outgoing hero when its cached turn
		// history desyncs from our expanded turn order (e.g. the last hero before a solo-monster
		// wrap), leaving them at 0 actions. Refill them here if that happened.
		await this.#ensureOutgoingCharacterRefilled(outgoingCombatantId, outgoingRound);
		// The same desync skips `_onStartTurn` for the incoming combatant. Emit the turn-start
		// hook here if that happened, after the outgoing turn-end so the ordering matches a
		// normal advance.
		await this.#ensureIncomingTurnStarted(this.combatant ?? null);
		return result;
	}

	override async nextRound(): Promise<this> {
		this.#syncTurnIndexWithAliveTurns();
		const preferredFirstTurnIdentity = this.#resolveTurnIdentityAtIndex(this.turns, 0);
		// Capture the outgoing combatant before advancing so the turn-end refill in
		// `_onEndTurn` targets the right one. Cleared in `finally` so it never leaks.
		this.#endingTurnCombatantId = this.combatant?.id ?? null;
		const outgoingCombatantId = this.#endingTurnCombatantId;
		const outgoingRound = this.round;
		this.#endingTurnRefilledCharacterId = null;
		this.#turnStartedCombatantId = null;
		this.#backstopClearedHistoryCombatantId = null;
		let intercepted: boolean;
		let result: this;
		try {
			({ intercepted, result } = await this.#runAtomicTurnStateOperation(
				preferredFirstTurnIdentity,
				async () => (await super.nextRound()) as this,
			));
		} finally {
			this.#endingTurnCombatantId = null;
		}
		this.#syncTurnIndexWithAliveTurns({ preferredTurnIdentity: preferredFirstTurnIdentity });
		if (!intercepted) {
			await this.#persistAtomicTurnState({ turn: this.turn });
		}
		await this.#restoreNonCharacterTurnState(this.combatant ?? null);
		// Backstop the outgoing hero's refill in case Foundry skipped `_onEndTurn` for them
		// (see `nextTurn`); no-op when `_onEndTurn` already handled it.
		await this.#ensureOutgoingCharacterRefilled(outgoingCombatantId, outgoingRound);
		// Same for the incoming combatant's turn-start hook when `_onStartTurn` was skipped.
		await this.#ensureIncomingTurnStarted(this.combatant ?? null);
		return result;
	}

	override async previousTurn(): Promise<this> {
		this.#syncTurnIndexWithAliveTurns();
		// Clear any claim from a prior forward advance so a turn-end fired for this hero
		// later (e.g. after navigating back to them) is never mistaken for a duplicate.
		this.#endingTurnRefilledCharacterId = null;
		this.#turnStartedCombatantId = null;
		this.#backstopClearedHistoryCombatantId = null;
		const preferredPreviousTurnIdentity = this.#resolvePreviousTurnIdentity();
		const { intercepted, result } = await this.#runAtomicTurnStateOperation(
			preferredPreviousTurnIdentity,
			async () => (await super.previousTurn()) as this,
		);
		this.#syncTurnIndexWithAliveTurns({
			preferredTurnIdentity: preferredPreviousTurnIdentity,
		});
		if (!intercepted) {
			await this.#persistAtomicTurnState({ turn: this.turn });
		}
		await this.#restoreNonCharacterTurnState(this.combatant ?? null);
		return result;
	}

	override async previousRound(): Promise<this> {
		this.#syncTurnIndexWithAliveTurns();
		// Clear any claim from a prior forward advance (see `previousTurn`).
		this.#endingTurnRefilledCharacterId = null;
		this.#turnStartedCombatantId = null;
		this.#backstopClearedHistoryCombatantId = null;
		const preferredLastTurnIdentity = this.#resolveTurnIdentityAtIndex(
			this.turns,
			Math.max(this.turns.length - 1, 0),
		);
		const { intercepted, result } = await this.#runAtomicTurnStateOperation(
			preferredLastTurnIdentity,
			async () => (await super.previousRound()) as this,
		);
		this.#syncTurnIndexWithAliveTurns({ preferredTurnIdentity: preferredLastTurnIdentity });
		if (!intercepted) {
			await this.#persistAtomicTurnState({ turn: this.turn });
		}
		await this.#restoreNonCharacterTurnState(this.combatant ?? null);
		return result;
	}

	override update(...args: Parameters<Combat['update']>): Promise<this | undefined> {
		const [updateData, operation] = args;
		if (updateData == null || typeof updateData !== 'object' || Array.isArray(updateData)) {
			return super.update(...args) as Promise<this | undefined>;
		}

		const shouldAugmentTurnState =
			this.#pendingAtomicTurnIdentity !== null || 'turn' in updateData || 'round' in updateData;
		if (!shouldAugmentTurnState) {
			return super.update(...args) as Promise<this | undefined>;
		}

		this.#didInterceptAtomicTurnStateUpdate = true;
		const nextUpdateData = this.#buildAtomicTurnStateUpdate(
			updateData as Record<string, unknown>,
		) as Parameters<Combat['update']>[0];
		return super.update(nextUpdateData, operation) as Promise<this | undefined>;
	}

	override _sortCombatants(a: Combatant.Implementation, b: Combatant.Implementation): number {
		return sortCombatants(a, b);
	}

	async _onDrop(event: DragEvent & { target: EventTarget & HTMLElement }) {
		event.preventDefault();

		const dropResolution = resolveDropContext({
			combat: this as Combat,
			turns: this.turns,
			event,
			previousActiveTurnIdentity: this.#resolveCurrentTurnIdentity(),
		});
		if (!dropResolution) return false;

		if (game.user?.isGM) {
			return applyGmSort({
				combat: this as Combat,
				dropResolution,
				syncTurnToCombatant: (combatantIdOrIdentity, options) =>
					this.#syncTurnToCombatant(combatantIdOrIdentity, options),
			});
		}

		return applyOwnerSort({
			combat: this as Combat,
			dropResolution,
			syncTurnToCombatant: (combatantIdOrIdentity, options) =>
				this.#syncTurnToCombatant(combatantIdOrIdentity, options),
			requestSetActiveTurn: async (combatantId) => {
				await requestSetActiveCombatTurn({ combat: this, targetCombatantId: combatantId });
			},
		});
	}
}

export { NimbleCombat };
