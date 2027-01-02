import { createSubscriber } from 'svelte/reactivity';
import { healsTheUser } from '#stepKinds/healing/healsTheUser.ts';
import { SYSTEM_ID, systemHookName } from '#system';
import type { CardEvent, CardEventMoment, EventHost, EventSink } from '#types/cardEvent.d.ts';
import type { UseCosts } from '#types/costReceipt.d.ts';
import type { EffectNode } from '#types/effectTree.js';
import type { OfferActor, OfferCard } from '#types/movement.js';
import type { PreparedUse } from '#types/preparedUse.d.ts';
import type { ResourceCost } from '#types/resourceCost.d.ts';
import { type ActivationEvents, openActivationEvents } from '#utils/chat/activationEvents.js';
import type { EffectCard } from '#utils/chat/applyEffectFromCard.js';
import { cardEventLink } from '#utils/chat/cardEventLink.js';
import {
	addCardEvents,
	addMomentEvents,
	type CardReaders,
	gmReaders,
	postUnreadLines,
	splitByReaders,
} from '#utils/chat/cardEvents.js';
import {
	freeUseEvent,
	freeUseEventHost,
	freeUseSink,
	inlineUsePlace,
	useCardHasSomethingToClick,
} from '#utils/chat/freeUseFold.js';
import { inlineUseSource, throwInlineUseDice } from '#utils/chat/inlineUseSource.js';
import { cardOf, hostOfInlineUse } from '#utils/chat/inlineUses.js';
import { cardSchemaHas } from '#utils/documents/cardSchemaHas.js';
import { itemIdentifier } from '#utils/documents/identifierFromName.js';
import { shownItemName } from '#utils/documents/shownItemName.js';
import { reconcileMovementOffers } from '#utils/movement/movementOffers.js';
import toMessageMode from '#utils/rolls/toMessageMode.js';
import { causingCardTargets } from '#utils/useItemFree/causingCardTargets.js';
import { placeAoEForMessage } from '../../canvas/placeAoEForMessage.js';
import { DamageRoll } from '../../dice/DamageRoll.js';
import { ANSWERS_CARD_FLAG } from '../../hooks/damageBackOnAttack.js';
import { applySelfStep, selfStepsOf } from '../../hooks/selfEffectsOnUse.js';
import { ItemActivationManager } from '../../managers/ItemActivationManager.js';
import { RulesManager } from '../../managers/RulesManager.js';
import { isRuleAutomationEnabled } from '../../settings/automationSettings.js';
import finishOptionUse from '../../utils/activation/finishOptionUse.js';
import {
	applyCasterConcentration,
	type ConcentrationSource,
} from '../../utils/actor/concentration.js';
import { actorTransformCreatureQuestions } from '../../utils/actorTransformation/actorTransformCreatureQuestions.js';
import {
	ACTOR_TRANSFORM_PART_PATH,
	actorTransformIdOf,
} from '../../utils/actorTransformation/actorTransformPart.js';
import { isActorTransformPartCreate } from '../../utils/actorTransformation/actorTransformPartCreate.js';
import { refuseUnusable } from '../../utils/actorTransformation/refuseUnusable.js';
import type { UnusableReason } from '../../utils/actorTransformation/unusableReason.js';
import { giveItemUseRecovery } from '../../utils/chargePool/giveItemUseRecovery.js';
import { askOnce } from '../../utils/cost/askOnce.js';
import confirmUsingBeyond from '../../utils/cost/confirmUsingBeyond.js';
import { giveBack, spendResourceCosts } from '../../utils/cost/costLedger.js';
import {
	fixedChargesOwed,
	spendFixedChargesOnly,
	withFixedChargeCost,
} from '../../utils/cost/fixedChargeCost.js';
import { refuseResourceCosts } from '../../utils/cost/itemResourceCosts.js';
import { emptyPoolNotice, spendPoolUses } from '../../utils/cost/poolUses.js';
import { applyBeyondConsequence, costsGoingBeyond } from '../../utils/cost/resourceCost.js';
import { cardCostsOf } from '../../utils/cost/resourceCostWords.js';
import { UseReceipt } from '../../utils/cost/useReceipt.js';
import {
	isKeptItemCreate,
	KEPT_ITEM_PATH,
	keptItemLinkOf,
} from '../../utils/keptItems/keptItemLink.js';
import localize from '../../utils/localize.js';
import { canHideRoll } from '../../utils/rolls/canHideRoll.js';
import { NO_DICE_SO_NICE_FLAGS } from '../../utils/rolls/showDiceAnimation.js';
import { CASTER_SAVE_FLAG, casterSaveOf } from '../../utils/spell/casterTarget.js';
import {
	GRANTED_SPELL_PATH,
	grantedSpellLinkOf,
	isGrantedSpellCreate,
} from '../../utils/spell/grantedSpellLink.js';
import { missingSummonOf } from '../../utils/summons/summonNeeds.js';
import summonUnplacedForMessage from '../../utils/summons/summonUnplacedForMessage.js';
import { prepareStepUses, type StepUses } from '../../utils/useItemStep/prepareStepUses.js';

/** What the activation card needs to know of the use beyond its data. */
interface UseCardOptions {
	/** The lines of the use so far. */
	events: ActivationEvents | null;
	free: ItemActivationManager.FreeUse | null;
	/** The card goes to the GMs only. */
	hidden: boolean;
	/** What the use spent, to give back when the card fails. */
	receipt: UseReceipt | null;
}

/** A use after its refusals and choices, as its finish needs it. */
interface UseToFinish {
	/** Rolls with the choices, and spends what its dialog and its pool steps spend. */
	manager: ItemActivationManager;
	chosen: ItemActivationManager.UseChoices;
	options: ItemActivationManager.ActivationOptions;
	costs: UseCosts;
	/** What the `preUseItem` and `useItem` hooks both get. */
	useContext: Record<string, unknown>;
	/** The uses of its Use an Item steps before the card. */
	steps: StepUses;
}

/** The card types whose schema carries `system.concentration`. */
const CONCENTRATION_CARD_TYPES: ReadonlySet<string> = new Set(['spell', 'object']);

interface UsedItem {
	actor?: { name?: string | null; uuid?: string | null; id?: string | null } | null;
	name: string;
	type?: string;
	system?: unknown;
	uuid?: string | null;
	img?: string | null;
}

/** A free use that went on another card: where its lines went, and its Inline Use. */
interface FoldedUse {
	eventHost: EventHost;
	card: ChatMessage | null;
}

/**
 * A free use with a host card is an Inline Use on that card, headed by its line, with the other
 * lines of the use. A step of another use whose card would have nothing to click is one line of
 * that use. Null: the use keeps a card of its own.
 */
async function foldFreeUse(
	item: UsedItem,
	chatData: OfferCard,
	events: CardEvent[],
	use: UseCardOptions,
): Promise<FoldedUse | null> {
	const host = use.free?.host;
	if (!host || !use.free) return null;
	const line = (useId?: string) =>
		freeUseEvent({
			actorName: item.actor?.name ?? '',
			actorUuid: item.actor?.uuid,
			item: { name: shownItemName(item), uuid: item.uuid, img: item.img },
			reason: (use.free as ItemActivationManager.FreeUse).reason,
			paid: ((chatData.system as { costs?: unknown[] } | undefined)?.costs?.length ?? 0) > 0,
			effects: (chatData.system?.activation?.effects ?? []) as EffectNode[],
			...(useId ? { useId } : {}),
		});

	const place = inlineUsePlace(host, {
		gmOnly: use.hidden,
		readers: chatData as unknown as CardReaders,
	});
	if (place) {
		const useId = foundry.utils.randomID();
		const lines = use.free.lineId ? events : [line(useId), ...events];
		const source = inlineUseSource(chatData as never, useId);
		if (!(await place.store(source, lines))) return null;
		use.events?.posted(place.sink);
		const card = cardOf<ChatMessage>(useId) ?? null;
		throwInlineUseDice(chatData as never, (hostOfInlineUse(card) as { id?: string } | null)?.id);
		return { eventHost: place.eventHost, card };
	}

	if (useCardHasSomethingToClick(chatData.system as never)) return null;
	const sink = freeUseSink(host, { gmOnly: use.hidden, actor: item.actor });
	if (!sink) return null;
	if (!(await sink([line(), ...events]))) return null;
	use.events?.posted(sink);
	await applySelfStepsWithoutCard(chatData);
	return { eventHost: freeUseEventHost(host, { gmOnly: use.hidden }), card: null };
}

/**
 * A use whose card a rule holds back: its lines go on a card of their own, headed by the use, and
 * so do the lines that come after and what the use ends.
 */
async function postWithoutCard(
	item: UsedItem,
	events: CardEvent[],
	use: UseCardOptions,
): Promise<EventHost> {
	const moment: CardEventMoment = {
		key: `once:${foundry.utils.randomID()}`,
		heading: {
			key: 'NIMBLE.chat.events.useHeading',
			data: { name: item.actor?.name ?? '', item: cardEventLink(shownItemName(item), item.uuid) },
		},
	};
	const whisper = use.hidden ? gmReaders() : [];
	const sink: EventSink = (lines) => addMomentEvents(moment, lines, { whisper });
	use.events?.posted(sink);
	if (events.length > 0) await sink(events);
	return { moment, whisper };
}

async function applySelfStepsWithoutCard(chatData: OfferCard): Promise<void> {
	if (!isRuleAutomationEnabled()) return;
	const card: EffectCard = {
		id: null,
		flags: (chatData as { flags?: Record<string, unknown> }).flags,
		system: chatData.system,
		update: async () => undefined,
	};
	for (const node of selfStepsOf(card)) {
		await applySelfStep(card, node).catch((error) =>
			console.error('Nimble | Could not apply the effects of the item to its user.', error),
		);
	}
}

export type { SystemItemTypes } from './itemInterfaces.js';

import type { SystemItemTypes } from './itemInterfaces.js';

// Forward declaration to avoid circular dependency
interface NimbleBaseActor extends Actor {
	initialized?: boolean;
	getDomain(): Set<string>;
	getRollData(item?: unknown): Record<string, unknown>;
}

/** Base system data that all item types share */
interface BaseItemSystemData {
	identifier?: string;
	macro?: string;
}

/**
 * Override and extend the basic Item implementation.
 * @extends {Item}
 */
class NimbleBaseItem<ItemType extends SystemItemTypes = SystemItemTypes> extends Item<ItemType> {
	declare type: ItemType;

	declare parent: NimbleBaseActor | null;

	declare initialized: boolean;

	declare rules: RulesManager;

	/** Null when its actor can use it now, else why not. The actor's data preparation sets it. */
	declare unusable?: UnusableReason | null;

	/** The name of the feature that replaces this one now, else null. The actor's data preparation sets it. */
	declare replacedBy?: string | null;

	/** Reference to the item that granted this item, if any */
	grantedBy: NimbleBaseItem | null = null;

	tags: Set<string> = new Set();

	#subscribe: ReturnType<typeof createSubscriber>;

	constructor(data: Item.CreateData<ItemType>, context?: Item.ConstructionContext) {
		super(data, context);

		this.#subscribe = createSubscriber((update) => {
			const updateItemHook = Hooks.on('updateItem', (triggeringDocument, _change, options) => {
				if ((options as { diff?: boolean }).diff === false) return;

				if (triggeringDocument._id === this.id) update();
			});

			return () => {
				Hooks.off('updateItem', updateItemHook);
			};
		});
	}

	/** ------------------------------------------------------ */
	/**                    Type Helpers                        */
	/** ------------------------------------------------------ */
	isType<TypeName extends SystemItemTypes>(type: TypeName): this is NimbleBaseItem<TypeName> {
		return type === (this.type as SystemItemTypes);
	}

	/** ------------------------------------------------------ */
	/**                       Getters                          */
	/** ------------------------------------------------------ */
	get identifier(): string {
		const systemData = this.system as unknown as BaseItemSystemData;
		return itemIdentifier(systemData.identifier, this.name);
	}

	get hasMacro(): boolean {
		const systemData = this.system as unknown as BaseItemSystemData;
		const macro = systemData.macro ?? '';
		return macro.trim().length > 0;
	}

	get reactive() {
		this.#subscribe();

		return this;
	}

	get sourceId(): string | undefined {
		return (
			this._stats.compendiumSource ??
			((this.flags as Record<string, Record<string, unknown>>)?.core?.source as string | undefined)
		);
	}

	/** Get the document reference (self-reference for ambient interface compatibility) */
	get document(): Item {
		return this as object as Item;
	}

	/** ------------------------------------------------------ */
	/**                      Data Prep                         */
	/** ------------------------------------------------------ */
	protected override _initialize(options?: Record<string, unknown>) {
		this.initialized = false;

		super._initialize(options);
	}

	override prepareData() {
		if (this.initialized) return;
		if (!this.parent || this.parent.initialized) {
			this.initialized = true;
			super.prepareData();
		}
	}

	override prepareBaseData(): void {
		super.prepareBaseData();

		const systemData = this.system as unknown as BaseItemSystemData;
		const sourceSystem = this._source.system as unknown as BaseItemSystemData;
		systemData.identifier = itemIdentifier(sourceSystem.identifier, this.name);

		// Resets
		this.tags = new Set();

		// Add basic tags
		this._populateBaseTags();

		// Setup rules TODO: Possibly move this further up in the data prep stage.
		// Cast for RulesManager compatibility (uses ambient NimbleBaseItem type)
		this.rules = new RulesManager(this as unknown as ConstructorParameters<typeof RulesManager>[0]);
	}

	_populateBaseTags(): void {
		this.tags.add(`identifier:${this.identifier}`);
		this.tags.add(`type:${this.type}`);
	}

	override prepareDerivedData(): void {
		this._populateDerivedTags();
	}

	_populateDerivedTags(): void {}

	/** ------------------------------------------------------ */
	/**                  Data Functions                        */
	/** ------------------------------------------------------ */
	getDomain(): Set<string> {
		const domain = this.tags;
		return domain;
	}

	/** ------------------------------------------------------ */
	/**                      Item Activation                   */
	/** ------------------------------------------------------ */

	/**
	 * A rule can take over its item's chat output (see
	 * NimbleBaseRule#suppressesActivationCard, e.g. a manual dice spend that
	 * posts its own card). The default activation card is suppressed only
	 * when the activation itself has nothing to show: no rolls and no effect
	 * nodes.
	 */
	protected _shouldSuppressActivationCard(
		rolls: unknown[],
		activation: { effects?: unknown[] } | null,
	): boolean {
		if (rolls.length > 0) return false;
		if ((activation?.effects?.length ?? 0) > 0) return false;
		// Gates the rules' `auto` branch only — see suppressesActivationCard().
		const automationEnabled = isRuleAutomationEnabled();
		return [...this.rules.values()].some(
			(rule) => !rule.disabled && rule.suppressesActivationCard({ automationEnabled }),
		);
	}

	/**
	 * Create the activation chat card unless a rule suppresses it, then fire
	 * the `useItem` hook. Shared tail of every activate() implementation.
	 *
	 * Concentration is applied here, not on the damage-applied path, which a
	 * roll-less activation never reaches.
	 */
	protected async _createActivationCard(
		chatData: unknown,
		rolls: unknown[],
		activation: { effects?: unknown[] } | null,
		hookContext: Record<string, unknown>,
		use: UseCardOptions = { events: null, free: null, hidden: false, receipt: null },
	): Promise<ChatMessage | null> {
		const suppressCard = this._shouldSuppressActivationCard(rolls, activation);
		const context = use.free ? { ...hookContext, free: use.free } : hookContext;

		let concentrating = false;
		try {
			const { outcome, end } = await applyCasterConcentration(
				this as object as ConcentrationSource,
				activation as Parameters<typeof applyCasterConcentration>[1],
			);
			concentrating = outcome === 'applied';
			use.receipt?.add(end);

			if (outcome === 'refused') {
				ui.notifications?.warn('NIMBLE.chat.concentrationFailed', { localize: true });
			}
		} catch (error) {
			console.error('Nimble | Could not apply concentration to the caster.', error);
			ui.notifications?.warn('NIMBLE.chat.concentrationFailed', { localize: true });
		}

		if (CONCENTRATION_CARD_TYPES.has((chatData as { type?: string })?.type ?? '')) {
			foundry.utils.setProperty(chatData as object, 'system.concentration', concentrating);
		}

		const card = chatData as OfferCard;
		if (!suppressCard && card.system && cardSchemaHas(card.type, 'movementOffers')) {
			card.system.movementOffers = reconcileMovementOffers(card, {
				source: this.actor as unknown as OfferActor | null,
			});
		}
		const events = use.events?.take() ?? [];
		const folded = suppressCard ? null : await foldFreeUse(this, card, events, use);
		if (folded) {
			const { eventHost, card: inlineUse } = folded;
			// @ts-expect-error - nimble.useItem is custom
			Hooks.callAll(systemHookName('useItem'), this, inlineUse, { ...context, eventHost });
			if (inlineUse) await this._afterUseCard(inlineUse);
			return inlineUse;
		}
		if (suppressCard) {
			const eventHost = await postWithoutCard(this, events, use);
			// @ts-expect-error - nimble.useItem is custom
			Hooks.callAll(systemHookName('useItem'), this, null, { ...context, eventHost });
			return null;
		}
		const { here, elsewhere } = splitByReaders(chatData as CardReaders, events);
		if (here.length > 0) {
			foundry.utils.setProperty(chatData as object, `flags.${SYSTEM_ID}.events`, here);
		}
		const chatCard = (await ChatMessage.create(chatData as ChatMessage.CreateData)) ?? null;
		use.events?.posted(chatCard ? (lines) => addCardEvents(chatCard as never, lines) : null);
		if (elsewhere.length > 0) await postUnreadLines(elsewhere);

		if (chatCard) {
			/**
			 * A hook event that fires after an item has been used.
			 * @function nimble.useItem
			 * @memberof hookEvents
			 * @param {Item} item                The item that was used
			 * @param {ChatMessage|null} chatMessage The chat message created by the item use, or its
			 *                                       Inline Use on another card; null when a rule
			 *                                       suppressed the card or the use is one line of
			 *                                       another use
			 * @param {Object} context            Additional context about the item use
			 * @param {Roll[]} context.rolls      The rolls associated with the item use
			 * @param {boolean} [context.isCritical] Whether the item use resulted in a critical hit
			 * @param {boolean} [context.isMiss]  Whether the item use resulted in a miss
			 * @param {Token[]} context.targets   The targets of the item use
			 * @param {Object} context.activation The activation the use was made with, after the weapon pick
			 * @param {Object} [context.eventHost] With no card: where the lines of the use went
			 * @param {Object} [context.free]   A use that a rule gave for free: what it is free of and why
			 */
			// @ts-expect-error - nimble.useItem is custom
			Hooks.callAll(systemHookName('useItem'), this, chatCard, context);
		}

		if (chatCard) await this._afterUseCard(chatCard);

		return chatCard;
	}

	/** Self healing, the area and the summons of a use, once its card or Inline Use exists. */
	private async _afterUseCard(chatCard: ChatMessage): Promise<void> {
		await (chatCard as unknown as { applySelfHealing?(): Promise<void> })
			.applySelfHealing?.()
			.catch((error) => console.error(error));
		await summonUnplacedForMessage(chatCard as never).catch((error) => console.error(error));
		// Begin AoE placement immediately; the card's place button remains as
		// the retry path. Reported rather than swallowed: Foundry installs no
		// unhandled-rejection handler, so without this a failure here leaves
		// nothing behind but a console entry nobody is looking at.
		void placeAoEForMessage(chatCard).catch((error) => {
			console.error(error);
			ui.notifications?.error('NIMBLE.aoe.placementFailed', { localize: true });
		});
	}

	/** Use the item: prepare the use, and finish it when it can go ahead. */
	async activate(
		options: ItemActivationManager.ActivationOptions = {},
	): Promise<ChatMessage | null> {
		const use = await this.prepareUse(options);
		return use ? use.finish() : null;
	}

	/**
	 * The first part of a use: every refusal and choice, the `preUseItem` gate and the check of
	 * the costs. Null when one of them stops the use. It changes nothing, so a caller can drop
	 * the use. The one order for every item kind; a kind changes it only through the protected
	 * steps below.
	 */
	async prepareUse(
		options: ItemActivationManager.ActivationOptions = {},
	): Promise<PreparedUse | null> {
		if (refuseUnusable(this.actor, this)) return null;
		const missingSummon = missingSummonOf(this.actor as never, this.id ?? '');
		if (missingSummon) {
			ui.notifications?.warn(
				localize('NIMBLE.summons.needs.notInPlay', { source: missingSummon.source }),
			);
			return null;
		}
		if (options?.executeMacro) return this.#prepareMacro();
		const actorTransformQuestions = await actorTransformCreatureQuestions(this);
		if (!actorTransformQuestions) return null;
		const steps = await prepareStepUses(this as never, options);
		if (!steps) return null;

		const manager = new ItemActivationManager(
			this as unknown as ConstructorParameters<typeof ItemActivationManager>[0],
			options,
		);
		// A dismissed row must never redirect this use to another cast of the same summon.
		if (options.summonId !== undefined && !manager.summon) return null;
		const choices = await manager.choose(actorTransformQuestions);
		if (!choices) return null;
		// A Form can start while the window is open.
		if (refuseUnusable(this.actor, this, ...choices.alsoUsed)) return null;
		const chosen =
			steps.actions > 0
				? {
						...choices,
						actionCostChanges: [...choices.actionCostChanges, { delta: steps.actions, minimum: 0 }],
					}
				: choices;
		if (options.confirmActions && !(await options.confirmActions(chosen.actionCostChanges))) {
			return null;
		}
		const useContext = {
			activation: chosen.activation,
			freeUse: chosen.freeUse,
			...(options.confirmedShortfalls ? { confirmedShortfalls: options.confirmedShortfalls } : {}),
			...(chosen.free ? { free: chosen.free } : {}),
			...this._useContext(chosen),
		};

		/**
		 * A hook event that fires before an item is used: after its choices, and before its
		 * rolls and costs.
		 * @function nimble.preUseItem
		 * @memberof hookEvents
		 * @param {Item} item           The item being used
		 * @param {Object} context       Additional context about the item use
		 * @param {Token[]} context.targets The targets of the item use
		 * @param {Object} context.activation The activation the use is made with, after the weapon pick
		 * @returns {boolean}  Explicitly return `false` to prevent the item from being used.
		 */
		// @ts-expect-error - nimble.preUseItem is a custom hook
		const allowed = Hooks.call(systemHookName('preUseItem'), this, {
			targets: chosen.targets,
			...useContext,
		});
		if (!allowed) return null;

		const costs = withFixedChargeCost(
			this as unknown as Item,
			useContext,
			this._costsOfUse(chosen),
		);
		if (!(await costs.approve())) return null;
		const finish = () => this._finishUse({ manager, chosen, options, costs, useContext, steps });
		const actor = this.actor;
		const castId = manager.summon?.id;
		const pool = manager.optionPool;
		return {
			actionCostChanges: chosen.actionCostChanges,
			finish:
				actor && (castId || pool) ? () => finishOptionUse(actor, castId, pool, finish) : finish,
			spendChargesOnly: () => spendFixedChargesOnly(this as unknown as Item, useContext),
		};
	}

	/**
	 * The second part of a use: roll, spend the costs, post the card and fire `useItem`. The
	 * rolls come first, as they read the creature before its costs are spent. With a Use an Item
	 * step before the card, the costs come first, then that use, then the rolls, so they read the
	 * creature in the Form that the step starts.
	 */
	protected async _finishUse({
		manager,
		chosen,
		options,
		costs,
		useContext,
		steps,
	}: UseToFinish): Promise<ChatMessage | null> {
		const rolledFirst = steps.none
			? await manager.getData({
					chargesOwed: fixedChargesOwed(this as unknown as Item, useContext),
				})
			: null;
		if (rolledFirst && (rolledFirst.activation === null || rolledFirst.rolls === null)) return null;

		if (options.question?.signal?.aborted) return null;
		const spent = await costs.spend();
		if (!spent) return null;
		const receipt = new UseReceipt(this.actor);
		receipt.add(...spent.receipts);
		try {
			for (const cost of spent.beyond) await applyBeyondConsequence(this.actor, cost);
		} catch (error) {
			await receipt.giveBack();
			throw error;
		}
		const { actionCostChanges } = chosen;

		const useEvents = openActivationEvents(this.actor);
		const stop = async () => {
			useEvents?.close();
			await receipt.giveBack();
			return null;
		};
		let card: ChatMessage | null;
		let hookContext: Record<string, unknown> = {};
		try {
			if (!steps.none && !(await steps.finish())) return stop();
			const {
				activation,
				rolls,
				rollHidden,
				incomingReactions,
				rerollHistory,
				primaryDieBonuses,
				noDiceThrown,
				dualWieldKeep,
			} = rolledFirst ?? (await manager.getData());
			if (activation === null || rolls === null) return stop();
			const { isCritical, isMiss } = rolls.find((roll) => roll instanceof DamageRoll) ?? {};

			// Pool-node side effects run only after the gate allowed the use and it is paid for.
			await manager.applyDeferredPoolNodes(receipt, useEvents);

			const shouldHide = rollHidden && canHideRoll(this.actor);
			receipt.recordCharges(spent.charges ?? []);
			const { charges } = receipt;

			let targets = chosen.targets.map((token) => token.document.uuid);
			if (targets.length === 0) targets = causingCardTargets(chosen.free, this.actor);
			const hasHealingEffect = activation.effects?.some(
				(effect: EffectNode) => effect.type === 'healing' && !healsTheUser(effect),
			);
			if (targets.length === 0 && this.actor && hasHealingEffect && this._healsSelfWithNoTarget()) {
				const actorTokens = this.actor.getActiveTokens();
				if (actorTokens.length > 0) {
					targets = [actorTokens[0].document.uuid];
				}
			}
			const casterSave = casterSaveOf(
				chosen.casterTarget,
				() => this.actor?.getActiveTokens()[0]?.document?.uuid,
			);
			if (casterSave && !targets.includes(casterSave.tokenUuid)) {
				targets = [...targets, casterSave.tokenUuid];
			}

			const chatData = foundry.utils.mergeObject(
				{
					author: game.user?.id,
					flavor: `${this.actor?.name}: ${shownItemName(this)}`,
					speaker: ChatMessage.getSpeaker({ actor: this.actor }),
					style: CONST.CHAT_MESSAGE_STYLES.OTHER,
					// Roll-less activations (descriptive features) post a card without dice audio
					sound: rolls.length > 0 ? CONFIG.sounds.dice : null,
					// Effect nodes refer to rolls by index. Keep the check after every effect roll.
					rolls: options.offerCheckRoll ? [...rolls, options.offerCheckRoll] : rolls,
					flags: {
						...(noDiceThrown ? NO_DICE_SO_NICE_FLAGS : {}),
						[SYSTEM_ID]: {
							itemId: this.id,
							itemUuid: this.uuid,
							...(options.offerCheck ? { offerCheck: options.offerCheck } : {}),
							...(chosen.weaponUuid ? { weaponUuid: chosen.weaponUuid } : {}),
							...(chosen.origin.uuid ? { origin: chosen.origin } : {}),
							...(options.opportunityAttack ? { opportunityAttack: true } : {}),
							actorId: this.actor?.id,
							tokenUuid: this.actor?.token?.uuid,
							...(charges.length > 0 ? { chargeConsumption: charges } : {}),
							...(chosen.free ? { freeUseReason: chosen.free.reason } : {}),
							...(options.useChain?.length ? { useChain: options.useChain } : {}),
							...(actionCostChanges.length > 0 ? { actionCostChanges } : {}),
							...(options.answersCardId ? { [ANSWERS_CARD_FLAG]: options.answersCardId } : {}),
							...(options.opportunityAttack ? { opportunityAttack: true } : {}),
							...(options.grantedFree ? { grantedFree: true } : {}),
							...(casterSave ? { [CASTER_SAVE_FLAG]: casterSave } : {}),
						},
					},
					system: {
						actorName: this.actor?.name ?? '',
						actorType: this.actor?.type ?? '',
						activation,
						costs: cardCostsOf(spent.taken),
						image: this.img || 'icons/svg/item-bag.svg',
						incomingReactions: [
							...(incomingReactions ?? []),
							...(dualWieldKeep ? [dualWieldKeep.entry] : []),
						],
						...(dualWieldKeep ? { pendingKeep: dualWieldKeep.pendingKeep } : {}),
						rerolls: rerollHistory?.rerolls ?? [],
						rollChanges: rerollHistory?.rollChanges ?? [],
						discardedCritTriggers: rerollHistory?.discardedCritTriggers ?? false,
						primaryDieBonuses: primaryDieBonuses ?? [],
						isCritical,
						isMiss,
						permissions: this.permission,
						rollMode: options.rollMode ?? 0,
						targets,
					},
					type: 'base',
				},
				await this.prepareChatCardData(options, chosen),
			);

			if (options.offerCheck && options.visibilityMode) {
				ChatMessage.applyMode(
					chatData as unknown as ChatMessage.CreateData,
					toMessageMode(options.visibilityMode),
				);
			}
			if (shouldHide) {
				// Whisper to GM users only
				const gmUsers = game.users?.filter((u) => u.isGM).map((u) => u.id) ?? [];
				(chatData as Record<string, unknown>).whisper = gmUsers;
			}

			hookContext = {
				rolls,
				isCritical,
				isMiss,
				discardedCritTriggers: rerollHistory?.discardedCritTriggers ?? false,
				targets: chosen.targets,
				...useContext,
			};
			card = await this._createActivationCard(chatData, rolls, activation, hookContext, {
				events: useEvents,
				free: chosen.free,
				hidden: !!shouldHide,
				receipt,
			});
			options.onUsed?.();
		} catch (error) {
			await stop();
			throw error;
		}
		// The recoveries read the pool tags as the use found them, as the riders did.
		try {
			await giveItemUseRecovery(this as unknown as Item, card, hookContext, spent.charges ?? []);
		} finally {
			spent.releaseTags?.();
		}
		await this._afterUse(card, chosen);
		return card;
	}

	/** What this kind adds to the `preUseItem` and `useItem` hook context. */
	protected _useContext(_chosen: ItemActivationManager.UseChoices): Record<string, unknown> {
		return {};
	}

	/** What the use costs: the Spend or Sacrifice costs, and what this kind costs. */
	protected _costsOfUse({ costs: chosenCosts }: ItemActivationManager.UseChoices): UseCosts {
		const { actor } = this;
		const { pools, resources: costs } = chosenCosts;
		const confirmBeyond = askOnce((beyond: ResourceCost[]) => confirmUsingBeyond(actor, beyond));

		const approve = async () => {
			const empty = emptyPoolNotice(actor, pools);
			if (empty) {
				ui.notifications?.error(empty);
				return false;
			}
			const beyond = costsGoingBeyond(actor, costs);
			const confirmed = beyond.length < 1 || (await confirmBeyond(beyond));
			return !refuseResourceCosts(actor, costs) && confirmed;
		};

		const spend = async () => {
			const spent = await spendResourceCosts(actor, costs, { confirmBeyond });
			if (!spent) {
				refuseResourceCosts(actor, costs);
				return null;
			}
			const poolUses = await spendPoolUses(actor, pools);
			if ('notice' in poolUses) {
				await giveBack(actor, spent.receipt);
				ui.notifications?.error(poolUses.notice);
				return null;
			}
			return {
				receipts: [spent.receipt, ...poolUses.receipts],
				taken: spent.taken,
				beyond: spent.beyond,
			};
		};

		return { approve, spend };
	}

	/** Whether a healing use with no target picked heals the user, as a potion does. */
	protected _healsSelfWithNoTarget(): boolean {
		return true;
	}

	/** Runs after the card is posted, or after a rule suppressed it (`card` is null). */
	protected async _afterUse(
		_card: ChatMessage | null,
		_chosen: ItemActivationManager.UseChoices,
	): Promise<void> {}

	/** Override in subclasses to add custom chat card data */
	async prepareChatCardData(
		_options: ItemActivationManager.ActivationOptions,
		_chosen?: ItemActivationManager.UseChoices,
	): Promise<Record<string, unknown>> {
		return {};
	}

	#prepareMacro(): PreparedUse | null {
		if (!this.hasMacro) {
			ui.notifications?.error(`There is no macro configured for ${this.name}.`);
			return null;
		}
		return { finish: () => this.#executeMacro() };
	}

	async #executeMacro(): Promise<null> {
		try {
			const systemData = this.system as unknown as BaseItemSystemData;
			const macro = systemData.macro ?? '';

			// eslint-disable-next-line @typescript-eslint/no-implied-eval
			const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
				...args: string[]
			) => (...args: unknown[]) => Promise<void>;
			new AsyncFunction('actor', 'item', macro)(this.actor, this);
		} catch (error) {
			ui.notifications?.error(
				`Could not execute the macro for ${this.name}. See the browser console for more details.`,
			);

			console.error(error);
		}

		return null;
	}

	/** ------------------------------------------------------ */
	/**                         Etc                            */
	/** ------------------------------------------------------ */

	/** ------------------------------------------------------ */
	/**                  Lifecycle Hooks                       */
	/** ------------------------------------------------------ */
	protected override async _preUpdate(
		changed: Record<string, unknown>,
		options: Item.Database.UpdateOptions,
		user: User.Stored,
	): Promise<boolean | undefined> {
		// Call preUpdate on all rules
		if (this.rules) {
			for (const rule of this.rules.values()) {
				const ruleWithPreUpdate = rule as object as {
					preUpdate?: (changes: Record<string, unknown>) => Promise<void>;
				};
				await ruleWithPreUpdate.preUpdate?.(changed);
			}
		}

		return (await super._preUpdate(changed, options, user)) ?? undefined;
	}

	override _onDelete(options, userId: string): void {
		// Call afterDelete on all rules. _onDelete fires on every connected
		// client; only the initiating user runs the cleanup so side effects
		// (actor updates, AE deletion) happen exactly once and never from a
		// client lacking owner permission.
		if (this.rules && game.user?.id === userId) {
			for (const rule of this.rules.values()) {
				const ruleWithAfterDelete = rule as object as {
					afterDelete?: () => Promise<void>;
				};
				// Fire and forget - afterDelete runs asynchronously after delete completes
				ruleWithAfterDelete.afterDelete?.();
			}
		}

		super._onDelete(options, userId);
	}

	/** ------------------------------------------------------ */
	/**                    Document CRUD                       */
	/** ------------------------------------------------------ */
	/**
	 * Only the module makes a part of a Form, and only a grant makes a Granted Spell or a Kept Item.
	 * Any other copy of one, such as a gift or a drop, is a normal item.
	 */
	protected override async _preCreate(
		data: Item.CreateData,
		options: Item.Database.PreCreateOptions,
		user: User.Stored,
	) {
		if (actorTransformIdOf(this) && !isActorTransformPartCreate(options)) {
			this.updateSource({
				[ACTOR_TRANSFORM_PART_PATH]: new foundry.data.operators.ForcedDeletion(),
			} as never);
		}
		if (grantedSpellLinkOf(this) && !isGrantedSpellCreate(options)) {
			this.updateSource({
				[GRANTED_SPELL_PATH]: new foundry.data.operators.ForcedDeletion(),
			} as never);
		}
		if (keptItemLinkOf(this) && !isKeptItemCreate(options)) {
			this.updateSource({
				[KEPT_ITEM_PATH]: new foundry.data.operators.ForcedDeletion(),
			} as never);
		}
		return super._preCreate(data, options, user);
	}

	static override async createDocuments(
		data: Array<Item | Item.CreateData> | undefined,
		operation?: Item.Database.CreateDocumentsOperation,
	): Promise<Item.Stored[]> {
		if (!data) return [] as Item.Stored[];
		const itemSources = data.map((d) => (d instanceof NimbleBaseItem ? d.toObject() : d)) as Array<
			Item.CreateData & Record<string, unknown>
		>;

		// TODO: Migrate older versions here

		const actor = operation?.parent;
		if (!actor) return Item.createDocuments(data, operation) as Promise<Item.Stored[]>;

		const items = itemSources.map((s) => {
			const source = s as Record<string, unknown>;
			if (!(operation?.keepId || operation?.keepEmbeddedIds)) source._id = foundry.utils.randomID();

			return new CONFIG.Item.documentClass(s as Item.CreateData, {
				parent: actor,
			}) as NimbleBaseItem;
		});

		const outputSources = items.map((i) => i._source);

		// A part of a Form grants nothing: it would stay after the Form.
		for await (const item of isActorTransformPartCreate(operation) ? [] : [...items]) {
			(item as { prepareActorData?(): void })?.prepareActorData?.();
			const itemSource = item._source;
			const rules = [...item.rules.values()];

			for await (const rule of rules) {
				const ruleWithPreCreate = rule as object as {
					preCreate?: (args: Record<string, unknown>) => Promise<void>;
				};
				await ruleWithPreCreate.preCreate?.({
					itemSource,
					pendingItems: outputSources,
					tempItems: itemSources,
					operation,
				});
			}
		}

		return Item.createDocuments(
			outputSources as unknown as Item.CreateData[],
			operation,
		) as Promise<Item.Stored[]>;
	}

	override toObject(source = true) {
		const data = super.toObject(source);

		if (source) return data;

		return foundry.utils.mergeObject(data, {
			identifier: this.identifier,
			rules: Array.from(this.rules).reduce(
				(rules, [id, rule]) => {
					rules[id] = rule.toObject?.() ?? {};
					rules[id].tooltipInfo = rule.tooltipInfo?.() ?? '';
					return rules;
				},
				{} as Record<string, Record<string, unknown>>,
			),
		});
	}
}

export { NimbleBaseItem };
