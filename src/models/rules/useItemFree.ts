import type { CardEventMoment, FreeUseHost, TurnMomentType } from '#types/cardEvent.d.ts';
import type { UseItemRef } from '#types/effectTree.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { ruleKey, ruleLabel } from '#utils/actor/actorRules.js';
import { isEnemyAttacker } from '#utils/actor/isEnemyAttacker.js';
import { getToggledTargetTags } from '#utils/actor/toggledEffects.js';
import { useItemForFree } from '#utils/actor/useItemForFree.js';
import { hasRuleCharge } from '#utils/chargePool/ruleChargeGate.js';
import { isActiveGM } from '#utils/isActiveGM.js';
import { turnMoment } from '#utils/lastsUntil/turnMoment.js';
import { findInitiativeCard } from '#utils/movement/findInitiativeCard.js';
import { firesCritTriggers } from '#utils/reroll/firesCritTriggers.js';
import { cardAttackOutcome } from '#utils/rolls/cardAttackOutcome.js';
import { FORM_EVENTS, type FormEvent } from '#utils/transformation/formEvents.js';
import { offerFreeUse } from '#utils/useItemFree/offerFreeUse.js';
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

const USES = ['item', 'items'] as const;
const HOW = ['atOnce', 'button', 'asNormal'] as const;
type How = (typeof HOW)[number];

/** At once is only for one item: a choice of items gets a button. */
function howOf(data: Record<string, unknown>): How {
	const how = (data.how as How | undefined) ?? 'atOnce';
	return how === 'atOnce' && data.uses === 'items' ? 'button' : how;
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
				showWhen: (data: Record<string, unknown>) => data.uses !== 'items',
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
					data.uses === 'items' ? HOW.filter((how) => how !== 'atOnce') : HOW,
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
					Array.isArray(data.freeOf) && data.freeOf.includes('mana'),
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

/** A normal use that a rule makes free, and whether it gives temp HP. */
export interface FreeNormalUse {
	free: ItemActivationManager.FreeUse;
	noTempHp: boolean;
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
	declare triggers: Trigger[];
	declare how: How;

	declare manaAtLeast: number;
	declare freeOf: ItemActivationManager.FreeOf[];
	declare upcast: boolean;
	declare againstQuarry: boolean;
	declare chargePoolIdentifier: string;
	declare noTempHp: boolean;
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
		if (context.sourceActor !== this.actor) return;
		if (this.#lists(context.sourceItem)) return;
		if (spellCastMatches(context.sourceItem, context.manaSpent, this.manaAtLeast)) {
			await this.#useOnce('onSpellCast', context.card, context);
		}
		if (!context.card) return;
		const outcome = cardAttackOutcome(context.card);
		if (!outcome) return;
		for (const trigger of this.triggers) {
			if (!isAttackOutcomeTrigger(trigger) || !attackOutcomeMatches(trigger, outcome)) continue;
			if (trigger === 'onCrit' && this.againstQuarry && !this.#strikesQuarry(context)) continue;
			await this.#useOnce(trigger, context.card, context);
		}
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
		await this.#on('onSaveFail', context);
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
	override async onFormEvent({ actor, events, host }: FormEventContext): Promise<void> {
		if (actor !== this.actor) return;
		for (const event of events) await this.#use(event, { host, tested: true });
	}

	/**
	 * The free use that the normal use of this item gets from this rule, while its condition is
	 * true and its pool has a charge. Null when the rule does not make it free.
	 */
	freeNormalUse(item: IdentifiedItem): FreeNormalUse | null {
		if (howOf(this.#data()) !== 'asNormal' || this.disabled || !this.isOnActor) return null;
		if (!this.#lists(item) || !this.test()) return null;
		if (!hasRuleCharge(this.actor, this.#pool())) return null;
		return {
			free: {
				...this.#free({ key: `${WORDS}.normalLine`, data: { feature: ruleLabel(this) } }),
				upcast: true,
				aimed: true,
			},
			noTempHp: this.noTempHp,
		};
	}

	// Rules from before these fields read them as empty.
	#pool(): string {
		return (this.chargePoolIdentifier ?? '').trim();
	}

	#data(): Record<string, unknown> {
		return { uses: this.uses, how: this.how };
	}

	/** The items the rule can use: its one item, or its list. */
	#refs(): UseItemRef[] {
		if (this.uses === 'items') return this.items ?? [];
		const identifier = this.itemIdentifier.trim();
		return identifier ? [{ identifier, name: '', img: null, uuid: null }] : [];
	}

	/** Whether the item is one this rule uses. A use of it does not set off the rule again. */
	#lists(item: unknown): boolean {
		const used = item as IdentifiedItem | null;
		const identifier = used?.identifier || used?.system?.identifier || '';
		return !!identifier && this.#refs().some((ref) => ref.identifier === identifier);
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
	async #useOnce(trigger: RuleTrigger, card: ChatMessage | null, event: object): Promise<void> {
		const cardId = card?.id;
		if (!cardId) {
			await this.#use(trigger, { event });
			return;
		}
		const key = `${ruleKey(this)}:${trigger}:${cardId}`;
		if (usedForCard.has(key) || !this.#fires(trigger)) return;
		markUsedForCard(key);
		await this.#use(trigger, { cardId, host: { cardId } });
	}

	#fires(trigger: Trigger, { tested = false } = {}): boolean {
		if (!this.triggers.includes(trigger) || howOf(this.#data()) === 'asNormal') return false;
		if (this.#refs().length < 1) return false;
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
		return { of: [...this.freeOf], reason, ...(pool ? { chargePool: pool } : {}) };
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
			if (howOf(this.#data()) === 'button') await this.#offer(reason, use);
			else await this.#useAtOnce(reason, use.host);
		} finally {
			inFlight.delete(key);
		}
	}

	async #useAtOnce(
		reason: ItemActivationManager.FreeUse['reason'],
		host: FreeUseHost | undefined,
	): Promise<void> {
		if (!hasRuleCharge(this.actor, this.#pool())) return;
		const free: ItemActivationManager.FreeUse = {
			...this.#free(reason),
			...(host ? { host } : {}),
			...(this.upcast ? { upcast: true } : {}),
		};
		const extras = this.noTempHp ? [{ noTempHp: true }] : [];
		await useItemForFree(this.actor as never, this.itemIdentifier.trim(), free, ...extras);
	}

	/** A line with a button on the card of the event; with no card, on a card of the event. */
	async #offer(reason: ItemActivationManager.FreeUse['reason'], use: TriggeredUse): Promise<void> {
		const actor = this.actor as unknown as StepActor & { uuid: string; name: string | null };
		const items = usableItemsOf(actor, this.#refs());
		if (items.length < 1) return;
		const host =
			use.host ??
			(await use.eventCard?.()) ??
			(use.event ? { moment: eventMoment(use.event, actor) } : null);
		if (!host) return;
		const choice = (this.chooseOne ?? '').trim();
		await offerFreeUse(
			{
				holder: { uuid: actor.uuid, name: actor.name ?? '' },
				items: items.map(({ system, name, img, uuid }) => ({
					identifier: system?.identifier ?? '',
					name,
					img: img ?? null,
					uuid,
				})),
				free: { ...this.#free(reason), upcast: true },
				noTempHp: this.noTempHp,
				...(choice ? { choice: { name: choice, holderUuid: actor.uuid } } : {}),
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
}

export { UseItemFreeRule };
