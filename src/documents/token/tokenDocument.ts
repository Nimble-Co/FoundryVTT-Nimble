import { AFTER_RULES_PHASE } from '#documents/activeEffect/multiplyDownChange.js';
import { systemHookName } from '#system';
import { isMovementTrackingAutomationEnabled } from '../../settings/automationSettings.js';
import { isDormantCondition } from '../../utils/actor/dormantConditions.js';
import {
	type ActorTransformHolder,
	currentActorTransform,
} from '../../utils/actorTransformation/currentActorTransform.js';
import { nextTokenSize, type SizedToken } from '../../utils/actorTransformation/nextTokenSize.js';
import { type PlacedToken, resizedPlace } from '../../utils/actorTransformation/resizedPlace.js';
import {
	type ActorWithTokens,
	changedByOthers,
	syncTokenSizes,
} from '../../utils/actorTransformation/syncTokenSizes.js';
import {
	ACTOR_TRANSFORM_SIZE_OPTION,
	type TokenPlace,
	tokenSizeFlags,
} from '../../utils/actorTransformation/tokenSize.js';
import { isActiveGM } from '../../utils/isActiveGM.js';
import { buildMovementRecord } from '../../utils/movement/buildMovementRecord.js';
import { isInStartedCombat } from '../../utils/movement/isInStartedCombat.js';
import { type DeltaToken, hasNoOwnDelta } from '../../utils/tokens/ownDelta.js';
import type { NimbleCombatant } from '../combatant/combatant.svelte.js';
import type { NimbleTokenLayer } from './tokenLayer.js';

/** The token of a combatant has another image or name. */
export const COMBATANT_LOOK_HOOK = systemHookName('combatantLookChanged');

interface CombatantCreateData {
	type: string;
	tokenId: string;
	sceneId: string;
	actorId: string;
	hidden: boolean;
}

/** The changes of effects that a combat tracker shows. */
interface ShownOverrides {
	name?: string;
	texture?: { src?: string };
}

interface TokenMove {
	origin: TokenPlace;
	destination: TokenPlace;
}

interface StoredTokenActor {
	prototypeToken?: {
		randomImg?: boolean;
		texture?: { src?: string | null };
	};
}

function isStoredTokenTexture(src: string | null | undefined): src is string {
	return !!src && src !== CONST.DEFAULT_TOKEN;
}

function storedActorTokenTexture(actor: StoredTokenActor | null | undefined): string | null {
	if (!actor?.prototypeToken || actor.prototypeToken.randomImg) return null;
	const src = actor.prototypeToken.texture?.src;
	return isStoredTokenTexture(src) ? src : null;
}

export class NimbleTokenDocument extends TokenDocument {
	override prepareBaseData(): void {
		super.prepareBaseData();
		const actor = this.actor as (ActorTransformHolder & { _source: { name: string } }) | null;
		// A Form adds its name to this one, so do not start with the name that it gives the actor.
		if (!this._source.name && actor && currentActorTransform(actor)) this.name = actor._source.name;
	}

	/**
	 * Core applies only its own phases to a token. The actor keeps the `token.` changes of the
	 * phase after the rules (Multiply, round down) apart, so they apply here, after final.
	 */
	override prepareData(): void {
		const skipped = this.isLazyDelta && !!this.actor;
		super.prepareData();
		if (skipped) return;
		(this as unknown as { applyActiveEffects(phase: string): void }).applyActiveEffects(
			AFTER_RULES_PHASE,
		);
	}

	/** A dormant condition does nothing, so Foundry's own blindness and invisibility do not see it. */
	override hasStatusEffect(statusId: string): boolean {
		if (isDormantCondition(this.actor, statusId)) return false;
		return super.hasStatusEffect(statusId);
	}

	/**
	 * Core compares the look of an unlinked token with the one it kept. When a combat loads the actor
	 * of the token with the world, core keeps the look without the effects, and the end of an effect
	 * then changes nothing.
	 * An actor can also load after a Form of its base actor changed, so its token gets its size here.
	 */
	protected override _onDeltaMaterialized(): void {
		super._onDeltaMaterialized();
		const token = this as unknown as { overrides: object; _priorOverrides: object | null };
		token._priorOverrides = token.overrides;

		const inScene = this.parent?.tokens.get(this.id ?? '') === this;
		if (!game.ready || !inScene || !this.actor || !isActiveGM()) return;
		if (changedByOthers.has(String(this.actor.id))) return;
		syncTokenSizes(this.actor as unknown as ActorWithTokens).catch((error) =>
			console.error('Nimble | Could not change the size of the token of a Form.', error),
		);
	}

	protected override async _preCreate(
		data: TokenDocument.CreateData,
		options: TokenDocument.Database.PreCreateOptions,
		user: User.Stored,
		// biome-ignore lint/suspicious/noConfusingVoidType: Matching parent class signature
	): Promise<boolean | void> {
		const allowed = await super._preCreate(data, options, user);
		if (allowed === false) return false;
		this.#takeActorTransformSize({ isNew: !(options as { isUndo?: boolean }).isUndo });
		this.#takeStoredTexture();
		if (hasNoOwnDelta(this as unknown as DeltaToken)) this.updateSource({ delta: {} });
		return allowed;
	}

	#takeActorTransformSize({ isNew }: { isNew: boolean }): void {
		const token = this as unknown as PlacedToken & SizedToken & { _source: TokenPlace };
		const actor = this.actor as ActorTransformHolder | null;
		const next = nextTokenSize(token, actor && currentActorTransform(actor), { isNew });
		if (!next) return;
		this.updateSource({
			...resizedPlace(token, token._source, next.size),
			flags: tokenSizeFlags(token, next.stored),
		} as object);
	}

	/**
	 * A drop can still arrive as the default image when the actor already stores token art.
	 * Copy that stored path only. Do not fetch the file.
	 */
	#takeStoredTexture(): void {
		const actorId = this.actorId;
		if (!actorId || isStoredTokenTexture(this.texture?.src)) return;

		const stored = storedActorTokenTexture(game.actors.get(actorId));
		if (stored) this.updateSource({ texture: { src: stored } });
	}

	/** Core calls this after effects can have changed the token, and changes `before` itself. */
	protected override _renderActiveEffectChanges(
		before: Parameters<TokenDocument['_renderActiveEffectChanges']>[0] & ShownOverrides,
	): void {
		const { overrides } = this as unknown as { overrides: ShownOverrides };
		const changed =
			before.name !== overrides.name || before.texture?.src !== overrides.texture?.src;
		super._renderActiveEffectChanges(before);
		if (!changed) return;
		const combatants = [...(game.combats ?? [])].flatMap((combat) =>
			[...combat.combatants].filter(
				({ tokenId, sceneId }) => tokenId === this.id && sceneId === this.parent?.id,
			),
		) as unknown as NimbleCombatant[];
		if (!combatants.length) return;
		for (const combatant of combatants) combatant.followToken();
		void ui.combat?.render();
		(Hooks.callAll as (event: string) => void)(COMBATANT_LOOK_HOOK);
	}

	static getCombatantType(token: TokenDocument): string {
		const actorType = token.actor?.type as string | undefined;
		switch (actorType) {
			case 'character':
				return 'character';
			case 'soloMonster':
				return 'soloMonster';
			default:
				return 'npc';
		}
	}

	static override async createCombatants(
		tokens: TokenDocument[],
		{ combat }: { combat?: Combat | null } = {},
	): Promise<Combatant[]> {
		// Get the current scene ID - this is the authoritative source
		const currentSceneId = canvas.scene?.id;
		if (!currentSceneId) throw new Error('No active scene');

		// Identify the target Combat encounter
		let targetCombat: Combat | undefined = combat ?? game.combats.viewed ?? undefined;

		// If no combat exists or the viewed combat is for a different scene, create a new one
		if (!targetCombat || (targetCombat.scene?.id && targetCombat.scene.id !== currentSceneId)) {
			if (game.user.isGM) {
				const cls = getDocumentClass('Combat');
				targetCombat = await cls.create({ scene: currentSceneId, active: true });
			} else throw new Error(game.i18n.localize('COMBAT.NoneActive'));
		}

		if (!targetCombat) throw new Error('Could not create combat');

		// Add tokens to the Combat encounter
		const createData = new Set(tokens).reduce<CombatantCreateData[]>((arr, token) => {
			if (token.inCombat) return arr;

			const combatantType = NimbleTokenDocument.getCombatantType(token);

			// Use token.parent?.id if available, otherwise fall back to current scene ID
			const tokenSceneId = token.parent?.id ?? currentSceneId;

			arr.push({
				type: combatantType,
				tokenId: token.id ?? '',
				sceneId: tokenSceneId,
				actorId: token.actorId ?? '',
				hidden: token.hidden ?? false,
			});

			return arr;
		}, []);

		const created = await targetCombat.createEmbeddedDocuments(
			'Combatant',
			createData as Combatant.CreateData[],
		);
		return created ?? [];
	}

	/** When a module stops a move, core still writes the other changes. The stored size must stay too. */
	protected override async _preUpdate(
		changed: TokenDocument.UpdateData,
		options: TokenDocument.Database.PreUpdateOptions,
		user: User.Stored,
		// biome-ignore lint/suspicious/noConfusingVoidType: Matching parent class signature
	): Promise<boolean | void> {
		const allowed = await super._preUpdate(changed, options, user);
		if (allowed === false) return false;
		const { movement } = options as { movement?: Record<string, object> };
		const resizes = ACTOR_TRANSFORM_SIZE_OPTION in options && movement?.[this.id ?? ''];
		return resizes && !('width' in changed) ? false : allowed;
	}

	protected override _onUpdate(
		changed: TokenDocument.UpdateData,
		options: TokenDocument.Database.OnUpdateOptions,
		userId: string,
	): void {
		super._onUpdate(changed, options, userId);
		if (!(ACTOR_TRANSFORM_SIZE_OPTION in options) || canvas.scene !== this.parent) return;
		const { _movement: moves } = options as { _movement?: Record<string, TokenMove> };
		const here = this._source as unknown as TokenPlace;
		// With no move, a Form ended and the token keeps a size that the GM set.
		const { origin, destination } = moves?.[this.id ?? ''] ?? { origin: here, destination: here };
		(canvas.tokens as unknown as NimbleTokenLayer).resizeUndo(
			this as unknown as Parameters<NimbleTokenLayer['resizeUndo']>[0],
			origin,
			destination,
		);
	}

	#lastFinishedMovementId: string | null = null;

	// Core records only for the combat this client views; Spaces Moved This Turn
	// reads every started combat.
	protected override _shouldRecordMovementHistory(): boolean {
		if (!isMovementTrackingAutomationEnabled()) return super._shouldRecordMovementHistory();
		return isInStartedCombat(this);
	}

	protected override _onUpdateMovement(
		movement: TokenDocument.MovementOperation,
		operation: TokenDocument.Database.OnUpdateOptions,
		user: User.Stored,
	): void {
		super._onUpdateMovement(movement, operation, user);
		if (ACTOR_TRANSFORM_SIZE_OPTION in operation || this.movement.id !== movement.id) return;
		this.#emitMovementFinished();
	}

	protected override _onMovementStopped(): void {
		super._onMovementStopped();
		this.#emitMovementFinished();
	}

	// Runs on every client. `this.movement` already carries the final state when
	// core calls the callbacks above, so one check covers checkpoints and stops.
	#emitMovementFinished(): void {
		if (!isMovementTrackingAutomationEnabled()) return;
		const movement = this.movement as unknown as Parameters<typeof buildMovementRecord>[1];
		if (movement.state !== 'completed' && movement.state !== 'stopped') return;
		const movementId = movement.chain[0] ?? movement.id;
		if (this.#lastFinishedMovementId === movementId) return;
		this.#lastFinishedMovementId = movementId;

		const record = buildMovementRecord(
			this as unknown as Parameters<typeof buildMovementRecord>[0],
			movement,
		);
		if (!record) return;
		// @ts-expect-error - movementFinished is a custom system hook
		Hooks.callAll(systemHookName('movementFinished'), record);
	}

	override getBarAttribute(
		barName: string,
		options?: { alternative?: string },
	): ReturnType<TokenDocument['getBarAttribute']> {
		const attribute = super.getBarAttribute(barName, options);
		if (!attribute) return null;

		const isMana = attribute.attribute === 'resources.mana';
		if (isMana) {
			attribute.editable = true;
		}

		return attribute;
	}
}
