import type {
	CardEventMoment,
	FreeUseHost,
	SpellTierRange,
	TurnMomentType,
} from '#types/cardEvent.d.ts';
import type { UseItemRef } from '#types/effectTree.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { ruleKey, ruleLabel } from '#utils/actor/actorRules.js';
import { isEnemyAttacker } from '#utils/actor/isEnemyAttacker.js';
import { getToggledTargetTags } from '#utils/actor/toggledEffects.js';
import { useItemForFree } from '#utils/actor/useItemForFree.js';
import { hasRuleCharge } from '#utils/chargePool/ruleChargeGate.js';
import { lineChoice } from '#utils/chat/lineChoice.js';
import { isActiveGM } from '#utils/isActiveGM.js';
import { turnMoment } from '#utils/lastsUntil/turnMoment.js';
import { findInitiativeCard } from '#utils/movement/findInitiativeCard.js';
import { firesCritTriggers } from '#utils/reroll/firesCritTriggers.js';
import { cardAttackOutcome, cardAttackRollMode } from '#utils/rolls/cardAttackOutcome.js';
import { isTieredSpell } from '#utils/spell/isTieredSpell.js';
import { currentForm } from '#utils/transformation/currentForm.js';
import { FORM_EVENTS, type FormEvent } from '#utils/transformation/formEvents.js';
import { offerFreeUse } from '#utils/useItemFree/offerFreeUse.js';
import { isSpellInTiers } from '#utils/useItemFree/spellsInTiers.js';
import { usableItemsOf } from '#utils/useItemStep/pickStepItem.js';
import type { ItemActivationManager } from '../../managers/ItemActivationManager.js';
import { choiceLabels } from './_rollUseRule.js';
import {
	attackOutcomeMatches,
	isAttackOutcomeTrigger,
	picksSpellCast,
	RULE_TRIGGERS,
	type RuleTrigger,
	spellCastMatches,
} from './_triggers.js';
import { withWidget } from './_widgetOption.js';
import {
	type ActorDyingContext,
	type ActorHealthContext,
	type FormEventContext,
	type InitiativeRolledContext,
	type ItemActivatedContext,
	type ItemUsedContext,
	NimbleBaseRule,
	type RestContext,
	type SaveResolvedContext,
	type TurnContext,
} from './base.js';

const WORDS = 'NIMBLE.rules.useItemFree';

const TRIGGERS = [...RULE_TRIGGERS, ...FORM_EVENTS] as const;
type Trigger = RuleTrigger | FormEvent;

// A free use is always free of actions; the activation adds 'action'.
const FREE_OF_CHOICES = ['uses', 'mana'] as const satisfies readonly ItemActivationManager.FreeOf[];

const USES = ['item', 'items', 'spell'] as const;
const HIGHEST_SPELL_TIER = 9;
const HOW = ['atOnce', 'button', 'asNormal'] as const;
type How = (typeof HOW)[number];

/** The rule lets the player choose: one of several items, or a spell. */
const isChoice = (data: Record<string, unknown>) => data.uses === 'items' || data.uses === 'spell';

/** At once is only for one item: a choice gets a button. */
function howOf(data: Record<string, unknown>): How {
	const how = (data.how as How | undefined) ?? 'atOnce';
	return how === 'atOnce' && isChoice(data) ? 'button' : how;
}

/** One of the triggers is an attack of the actor, by its outcome. */
function picksAttack(data: Record<string, unknown>): boolean {
	return Array.isArray(data.triggers) && data.triggers.some(isAttackOutcomeTrigger);
}

function tierField(name: 'lowest' | 'highest') {
	return new foundry.data.fields.NumberField({
		required: true,
		nullable: false,
		integer: true,
		min: 0,
		max: HIGHEST_SPELL_TIER,
		initial: 0,
		label: `${WORDS}.spellTiers.${name}`,
	});
}

// These events reach every client, so only the active GM acts on them.
const EVERY_CLIENT_TRIGGERS: ReadonlySet<RuleTrigger> = new Set(['onKill', 'onWound', 'onDying']);

// One free use for each card, though a card can reach the rule once for each target. Only the
// newest keys are kept: a card reaches the rule soon after it is made.
const usedForCard = new Set<string>();
const USED_FOR_CARD_KEPT = 200;
const inFlight = new Set<string>();

function markUsedForCard(key: string): void {
	usedForCard.add(key);
	if (usedForCard.size <= USED_FOR_CARD_KEPT) return;
	const oldest = usedForCard.values().next().value;
	if (oldest !== undefined) usedForCard.delete(oldest);
}

interface IdentifiedItem {
	identifier?: string;
	system?: { identifier?: string };
}

function schema() {
	const { fields } = foundry.data;

	return {
		type: new fields.StringField({ required: true, nullable: false, initial: 'useItemFree' }),
		uses: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'item',
			choices: choiceLabels('useItemFree', 'uses', USES),
			label: `${WORDS}.uses.label`,
			hint: `${WORDS}.uses.hint`,
		}),
		itemIdentifier: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '',
				label: `${WORDS}.itemIdentifier.label`,
				hint: `${WORDS}.itemIdentifier.hint`,
				showWhen: (data: Record<string, unknown>) => !isChoice(data),
			}),
		),
		items: new fields.ArrayField(
			new fields.SchemaField({
				identifier: new fields.StringField({ required: true, nullable: false, initial: '' }),
				name: new fields.StringField({ required: true, nullable: false, initial: '' }),
				img: new fields.StringField({ required: false, nullable: true, initial: null }),
				uuid: new fields.StringField({ required: false, nullable: true, initial: null }),
			}),
			withWidget({
				required: true,
				nullable: false,
				initial: [],
				label: `${WORDS}.items.label`,
				hint: `${WORDS}.items.hint`,
				widget: 'itemRefs',
				showWhen: (data: Record<string, unknown>) => data.uses === 'items',
			}) as unknown as never,
		),
		spellTiers: new fields.SchemaField(
			{ lowest: tierField('lowest'), highest: tierField('highest') },
			withWidget({
				required: true,
				nullable: false,
				label: `${WORDS}.spellTiers.label`,
				hint: `${WORDS}.spellTiers.hint`,
				widget: 'inlineFields',
				showWhen: (data: Record<string, unknown>) => data.uses === 'spell',
			}) as unknown as never,
		),
		triggers: new fields.ArrayField(
			new fields.StringField({
				required: true,
				nullable: false,
				initial: 'onTurnStart',
				choices: choiceLabels('useItemFree', 'triggers', TRIGGERS),
			}),
			withWidget({
				required: true,
				nullable: false,
				initial: [],
				label: `${WORDS}.triggers.label`,
				hint: `${WORDS}.triggers.hint`,
				showWhen: (data: Record<string, unknown>) => data.how !== 'asNormal',
			}) as unknown as never,
		),
		how: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: 'atOnce',
				choices: choiceLabels('useItemFree', 'how', HOW),
				label: `${WORDS}.how.label`,
				hint: `${WORDS}.how.hint`,
				choicesFor: (data: Record<string, unknown>) =>
					isChoice(data) ? HOW.filter((how) => how !== 'atOnce') : HOW,
			}),
		),
		manaAtLeast: new fields.NumberField(
			withWidget({
				required: true,
				nullable: false,
				integer: true,
				min: 0,
				initial: 0,
				label: `${WORDS}.manaAtLeast.label`,
				hint: `${WORDS}.manaAtLeast.hint`,
				showWhen: picksSpellCast,
			}),
		),
		freeOf: new fields.ArrayField(
			new fields.StringField({
				required: true,
				nullable: false,
				initial: 'uses',
				choices: choiceLabels('useItemFree', 'freeOf', FREE_OF_CHOICES),
			}),
			{
				required: true,
				nullable: false,
				initial: ['uses', 'mana'],
				label: `${WORDS}.freeOf.label`,
				hint: `${WORDS}.freeOf.hint`,
			} as unknown as never,
		),
		upcast: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.upcast.label`,
				hint: `${WORDS}.upcast.hint`,
				showWhen: (data: Record<string, unknown>) =>
					howOf(data) === 'atOnce' && Array.isArray(data.freeOf) && data.freeOf.includes('mana'),
			}),
		),
		againstQuarry: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.againstQuarry.label`,
				hint: `${WORDS}.againstQuarry.hint`,
				showWhen: (data: Record<string, unknown>) =>
					Array.isArray(data.triggers) && data.triggers.includes('onCrit'),
			}),
		),
		tieredSpellsOnly: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.tieredSpellsOnly.label`,
				hint: `${WORDS}.tieredSpellsOnly.hint`,
				showWhen: picksAttack,
			}),
		),
		sameRollMode: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.sameRollMode.label`,
				hint: `${WORDS}.sameRollMode.hint`,
				showWhen: (data: Record<string, unknown>) =>
					picksAttack(data) && howOf(data) !== 'asNormal',
			}),
		),
		chargePoolIdentifier: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '',
				label: `${WORDS}.chargePoolIdentifier.label`,
				hint: `${WORDS}.chargePoolIdentifier.hint`,
				widget: 'chargePoolPicker',
			}),
		),
		noTempHp: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: `${WORDS}.noTempHp.label`,
			hint: `${WORDS}.noTempHp.hint`,
		}),
		notCurrentForm: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.notCurrentForm.label`,
				hint: `${WORDS}.notCurrentForm.hint`,
				showWhen: (data: Record<string, unknown>) => data.uses !== 'spell',
			}),
		),
		chooseOne: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '',
				label: `${WORDS}.chooseOne.label`,
				hint: `${WORDS}.chooseOne.hint`,
				showWhen: (data: Record<string, unknown>) => howOf(data) === 'button',
			}),
		),
		cardText: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				initial: '',
				label: `${WORDS}.cardText.label`,
				hint: `${WORDS}.cardText.hint`,
				showWhen: (data: Record<string, unknown>) => howOf(data) === 'button',
			}),
		),
	};
}

declare namespace UseItemFreeRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

// The card of an event that has none of its own, shared by the rules that the event reaches.
const eventMoments = new WeakMap<object, CardEventMoment>();

function eventMoment(context: object, actor: { name?: string | null }): CardEventMoment {
	let moment = eventMoments.get(context);
	if (!moment) {
		moment = {
			key: `once:${foundry.utils.randomID()}`,
			heading: { key: 'NIMBLE.chat.events.forHeading', data: { names: actor.name ?? '' } },
		};
		eventMoments.set(context, moment);
	}
	return moment;
}

/** The card of the turn boundary, where its other lines go. */
function turnHost(type: TurnMomentType, context: TurnContext): FreeUseHost | undefined {
	const found = turnMoment(type, context.combatant as never, context.place);
	return found ? { moment: found.moment } : undefined;
}

/**
 * On each of its triggers, while its predicate passes, the actor uses the item named by
 * `itemIdentifier` with no window and no action spent, and per `freeOf` with no use limit and no
 * mana. The outcome of the actor's own attack is read from the attack card when it is made.
 * With a button, the card of the event gets a line that uses one of the items in its normal window.
 * As normal, the normal use of the items is free while the predicate passes.
 */
class UseItemFreeRule extends NimbleBaseRule<UseItemFreeRule.Schema> {
	static override worksOnEffects = false;

	static override group = 'triggers';
	static override description = `${WORDS}.description`;
	static override icon = 'fa-solid fa-forward';

	declare uses: (typeof USES)[number];
	declare itemIdentifier: string;
	declare items: UseItemRef[];
	declare spellTiers: SpellTierRange;
	declare triggers: Trigger[];
	declare how: How;

	declare manaAtLeast: number;
	declare freeOf: ItemActivationManager.FreeOf[];
	declare upcast: boolean;
	declare againstQuarry: boolean;
	declare tieredSpellsOnly: boolean;
	declare sameRollMode: boolean;
	declare chargePoolIdentifier: string;
	declare noTempHp: boolean;
	declare notCurrentForm: boolean;
	declare chooseOne: string;
	declare cardText: string;

	static override defineSchema(): UseItemFreeRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		const join = (values: readonly string[]) =>
			values
				.map((value) => `'${value}'`)
				.join(' <span class="nimble-type-summary__operator">|</span> ');
		return super.tooltipInfo(
			new Map([
				['itemIdentifier', 'string'],
				['triggers', join(TRIGGERS)],
				['manaAtLeast', 'number'],
				['freeOf', join(FREE_OF_CHOICES)],
				['upcast', 'boolean'],
				['againstQuarry', 'boolean'],
			]),
		);
	}

	override async onItemActivated(context: ItemActivatedContext): Promise<void> {
		if (context.sourceActor !== this.actor || this.#causedUse(context)) return;
		if (spellCastMatches(context.sourceItem, context.manaSpent, this.manaAtLeast)) {
			await this.#useOnce('onSpellCast', context.card, context);
		}
		if (!context.card) return;
		const outcome = cardAttackOutcome(context.card);
		if (!outcome) return;
		if (this.tieredSpellsOnly && !isTieredSpell(context.sourceItem)) return;
		for (const trigger of this.triggers) {
			if (!isAttackOutcomeTrigger(trigger) || !attackOutcomeMatches(trigger, outcome)) continue;
			if (trigger === 'onCrit' && this.againstQuarry && !this.#strikesQuarry(context)) continue;
			await this.#useOnce(trigger, context.card, context);
		}
	}

	/** A use of an item this rule uses, or a use this rule led to, does not set it off again. */
	#causedUse(context: ItemActivatedContext): boolean {
		if (this.uses !== 'spell' && this.#usesItem(context.sourceItem)) return true;
		return context.free?.causedBy?.includes(ruleKey(this)) === true;
	}

	/** A crit counts when a struck creature is this actor's quarry. */
	#strikesQuarry(context: ItemActivatedContext): boolean {
		const targets = context.targetActors ?? [];
		return targets.some((target) => getToggledTargetTags(this.actor, target).has('target:quarry'));
	}

	override async onAttackReceived(context: ItemUsedContext): Promise<void> {
		if (context.targetActor !== this.actor) return;
		if (!firesCritTriggers(context)) return;
		if (!isEnemyAttacker(context.sourceActor, this.actor, context.card)) return;
		await this.#useOnce('onCritReceived', context.card, context);
	}

	override async onActiveGmTurnStart(context: TurnContext): Promise<void> {
		await this.#on('onTurnStart', context, turnHost('turnStart', context));
	}

	override async onTurnEnd(context: TurnContext): Promise<void> {
		await this.#on('onTurnEnd', context, turnHost('turnEnd', context));
	}

	override async onActorKilled(context: ActorHealthContext): Promise<void> {
		await this.#on('onKill', context);
	}

	override async onActorWounded(context: ActorHealthContext): Promise<void> {
		await this.#on('onWound', context);
	}

	override async onSaveResolved(context: SaveResolvedContext): Promise<void> {
		if (context.outcome !== 'fail') return;
		await this.#on('onSaveFail', context, undefined, async () => ({ cardId: context.messageId }));
	}

	override async onRest(context: RestContext): Promise<void> {
		await this.#on('onRest', context);
	}

	override async onInitiativeRolled(context: InitiativeRolledContext): Promise<void> {
		await this.#on('onInitiative', context, undefined, async () => {
			const card = await findInitiativeCard(context.combatant, context.rollId);
			return card?.id ? { cardId: card.id } : null;
		});
	}

	override async onActorDying(context: ActorDyingContext): Promise<void> {
		await this.#on('onDying', context);
	}

	/** The conditions passed when the events happened, so they are not read again after an end. */
	override async onFormEvent({
		actor,
		events,
		host,
		startedForm,
	}: FormEventContext): Promise<void> {
		if (actor !== this.actor) return;
		for (const event of events) {
			const spares = startedForm ? { sparesForm: startedForm } : {};
			await this.#use(event, { host, tested: true, ...spares });
		}
	}

	/**
	 * The free use that the normal use of this item gets from this rule, while its condition is
	 * true and its pool has a charge. Null when the rule does not make it free.
	 */
	freeNormalUse(item: IdentifiedItem): ItemActivationManager.FreeUse | null {
		if (this.#how() !== 'asNormal' || this.disabled || !this.isOnActor) return null;
		const given =
			this.uses === 'spell' ? isSpellInTiers(item as never, this.#tiers()) : this.#usesItem(item);
		if (!given || this.#isCurrentForm(item) || !this.test()) return null;
		if (!hasRuleCharge(this.actor, this.#pool())) return null;
		return {
			...this.#free({ key: `${WORDS}.normalLine`, data: { feature: ruleLabel(this) } }),
			upcast: true,
			aimed: true,
		};
	}

	// Rules from before these fields read them as empty.
	#pool(): string {
		return (this.chargePoolIdentifier ?? '').trim();
	}

	#how(): How {
		return howOf({ uses: this.uses, how: this.how });
	}

	#tiers(): SpellTierRange {
		const { lowest = 0, highest = 0 } = this.spellTiers ?? {};
		return { lowest, highest: Math.max(lowest, highest) };
	}

	/** The items the rule can use: its one item, or its list. */
	#refs(): UseItemRef[] {
		if (this.uses === 'items') return this.items ?? [];
		const identifier = this.itemIdentifier.trim();
		return identifier ? [{ identifier, name: '', img: null, uuid: null }] : [];
	}

	/** Whether the item is one this rule uses. A use of it does not set off the rule again. */
	#usesItem(item: unknown): boolean {
		const used = item as IdentifiedItem | null;
		const identifier = used?.identifier || used?.system?.identifier || '';
		return !!identifier && this.#refs().some((ref) => ref.identifier === identifier);
	}

	/** With Not for the current form: the item gave the actor's current Form. */
	#isCurrentForm(item: IdentifiedItem): boolean {
		if (!this.notCurrentForm) return false;
		const current = currentForm(this.actor as never)?.identifier ?? '';
		return !!current && current === (item.identifier || item.system?.identifier || '');
	}

	async #on(
		trigger: RuleTrigger,
		context: { actor?: unknown },
		host?: FreeUseHost,
		eventCard?: () => Promise<FreeUseHost | null>,
	): Promise<void> {
		if (context.actor !== this.actor) return;
		await this.#use(trigger, { host, event: context, eventCard });
	}

	/** The card of the attack is the host of the use. */
	async #useOnce(
		trigger: RuleTrigger,
		card: ChatMessage | null,
		event: ItemActivatedContext | ItemUsedContext,
	): Promise<void> {
		const causedBy = 'free' in event ? event.free?.causedBy : undefined;
		const cardId = card?.id;
		if (!cardId) {
			await this.#use(trigger, { event, causedBy });
			return;
		}
		const key = `${ruleKey(this)}:${trigger}:${cardId}`;
		if (usedForCard.has(key) || !this.#fires(trigger)) return;
		markUsedForCard(key);
		const rollMode = this.sameRollMode ? cardAttackRollMode(card) : undefined;
		await this.#use(trigger, { cardId, host: { cardId }, causedBy, rollMode });
	}

	#fires(trigger: Trigger, { tested = false } = {}): boolean {
		if (!this.triggers.includes(trigger) || this.#how() === 'asNormal') return false;
		if (this.uses !== 'spell' && this.#refs().length < 1) return false;
		if (EVERY_CLIENT_TRIGGERS.has(trigger as RuleTrigger) && !isActiveGM()) return false;
		return this.isOnActor && (tested || this.test());
	}

	#reason(trigger: Trigger): { key: string; data?: { mana: string } } {
		if (trigger === 'onSpellCast' && this.manaAtLeast > 0) {
			return { key: `${WORDS}.reasons.onSpellCastMana`, data: { mana: String(this.manaAtLeast) } };
		}
		return { key: `${WORDS}.reasons.${trigger}` };
	}

	#free(reason: ItemActivationManager.FreeUse['reason']): ItemActivationManager.FreeUse {
		const pool = this.#pool();
		return {
			of: [...this.freeOf],
			reason,
			...(pool ? { chargePool: pool } : {}),
			...(this.noTempHp ? { noTempHp: true } : {}),
			...(this.uses === 'spell' ? { highestTier: this.#tiers().highest } : {}),
		};
	}

	/** The free use of a trigger: it names the rules that led to it, this rule last. */
	#triggeredFree(
		reason: ItemActivationManager.FreeUse['reason'],
		use: TriggeredUse,
	): ItemActivationManager.FreeUse {
		return {
			...this.#free(reason),
			causedBy: [...(use.causedBy ?? []), ruleKey(this)],
			...(use.sparesForm ? { sparesForm: use.sparesForm } : {}),
		};
	}

	async #use(trigger: Trigger, use: TriggeredUse = {}): Promise<void> {
		if (!this.#fires(trigger, { tested: use.tested })) return;
		const key = [ruleKey(this), trigger, ...(use.cardId ? [use.cardId] : [])].join(':');
		if (inFlight.has(key)) return;
		inFlight.add(key);
		const reason = {
			key: `${WORDS}.cardLine`,
			data: { trigger: this.#reason(trigger), feature: ruleLabel(this) },
		};
		try {
			if (this.#how() === 'button') await this.#offer(reason, use);
			else await this.#useAtOnce(reason, use);
		} finally {
			inFlight.delete(key);
		}
	}

	async #useAtOnce(
		reason: ItemActivationManager.FreeUse['reason'],
		use: TriggeredUse,
	): Promise<void> {
		if (!hasRuleCharge(this.actor, this.#pool())) return;
		const host = await this.#hostOf(use);
		const free: ItemActivationManager.FreeUse = {
			...this.#triggeredFree(reason, use),
			...(host ? { host } : {}),
			...(this.upcast ? { upcast: true } : {}),
			...(use.rollMode !== undefined ? { rollMode: use.rollMode } : {}),
		};
		await useItemForFree(this.actor as never, this.itemIdentifier.trim(), free);
	}

	/** The card that caused the use, else the card of the event, else a card of that event. */
	async #hostOf(use: TriggeredUse): Promise<FreeUseHost | null> {
		const actor = this.actor as unknown as { name?: string | null };
		return (
			use.host ??
			(await use.eventCard?.()) ??
			(use.event ? { moment: eventMoment(use.event, actor) } : null)
		);
	}

	/** A line with a button on the card of the event; with no card, on a card of the event. */
	async #offer(reason: ItemActivationManager.FreeUse['reason'], use: TriggeredUse): Promise<void> {
		const actor = this.actor as unknown as StepActor & { uuid: string; name: string | null };
		const spellTiers = this.uses === 'spell' ? this.#tiers() : null;
		const notCurrentForm = !spellTiers && !!this.notCurrentForm;
		const items = spellTiers ? [] : usableItemsOf(actor, this.#refs(), { notCurrentForm });
		if (!spellTiers && items.length < 1) return;
		const host = await this.#hostOf(use);
		if (!host) return;
		const choice = lineChoice(this.chooseOne, actor);
		await offerFreeUse(
			{
				holder: { uuid: actor.uuid, name: actor.name ?? '' },
				items: items.map(({ system, name, img, uuid }) => ({
					identifier: system?.identifier ?? '',
					name,
					img: img ?? null,
					uuid,
				})),
				...(spellTiers ? { spellTiers } : {}),
				free: { ...this.#triggeredFree(reason, use), upcast: true },
				...(this.sameRollMode ? { sameRollMode: true } : {}),
				...(choice ? { choice } : {}),
				...(notCurrentForm ? { notCurrentForm: true } : {}),
				text: (this.cardText ?? '').trim(),
				img: this.parentDocument.img ?? null,
			},
			host,
		);
	}
}

/** How a trigger reached the rule: its card, its host, and the event for a card of its own. */
interface TriggeredUse {
	cardId?: string;
	host?: FreeUseHost;
	tested?: boolean;
	event?: object;
	eventCard?: () => Promise<FreeUseHost | null>;
	/** The rules whose free uses led to the event. */
	causedBy?: readonly string[];
	/** The roll mode of the attack, for Same advantage or disadvantage. */
	rollMode?: number;
	/** The Form that a start or a change started. */
	sparesForm?: string;
}

export { UseItemFreeRule };
