import type {
	CardEventMoment,
	FreeUseHost,
	SpellSchoolFilter,
	SpellTierRange,
	TurnMomentType,
} from '#types/cardEvent.d.ts';
import type { UseItemRef } from '#types/effectTree.d.ts';
import type { StepActor } from '#types/useItemStep.d.ts';
import { ruleKey, ruleLabel } from '#utils/actor/actorRules.js';
import { getToggledTargetTags } from '#utils/actor/toggledEffects.js';
import { useItemForFree } from '#utils/actor/useItemForFree.js';
import {
	ACTOR_TRANSFORM_EVENTS,
	type ActorTransformEvent,
} from '#utils/actorTransformation/actorTransformEvents.js';
import { givesCurrentActorTransform } from '#utils/actorTransformation/currentActorTransform.js';
import { hasRuleCharge } from '#utils/chargePool/ruleChargeGate.js';
import { lineChoice } from '#utils/chat/lineChoice.js';
import { shownItemName } from '#utils/documents/shownItemName.js';
import { turnMoment } from '#utils/lastsUntil/turnMoment.js';
import { findInitiativeCard } from '#utils/movement/findInitiativeCard.js';
import { spacesBetween } from '#utils/movement/spacesBetween.js';
import { cardAttackOutcome, cardAttackRollMode } from '#utils/rolls/cardAttackOutcome.js';
import { isTieredSpell } from '#utils/spell/isTieredSpell.js';
import { offerFreeUse } from '#utils/useItemFree/offerFreeUse.js';
import { isSpellInTiers, spellSchoolTest } from '#utils/useItemFree/spellsInTiers.js';
import { usableItemsOf } from '#utils/useItemStep/pickStepItem.js';
import type { ItemActivationManager } from '../../managers/ItemActivationManager.js';
import { itemRefsField } from './_itemRefsField.js';
import { choiceLabels } from './_rollUseRule.js';
import {
	attackOutcomeMatches,
	isAttackOutcomeTrigger,
	OTHER_CREATURE_TRIGGERS,
	type OtherCreatureTrigger,
	picksSpellCast,
	RULE_TRIGGERS,
	type RuleTrigger,
	spellCastMatches,
} from './_triggers.js';
import { withWidget } from './_widgetOption.js';
import {
	type ActorTransformEventContext,
	type CreatureMissedContext,
	type FiredTrigger,
	type ItemActivatedContext,
	type ItemUsedContext,
	NimbleBaseRule,
	type TurnContext,
} from './base.js';

const WORDS = 'NIMBLE.rules.useItemFree';

const TRIGGERS = [...RULE_TRIGGERS, ...OTHER_CREATURE_TRIGGERS, ...ACTOR_TRANSFORM_EVENTS] as const;
type Trigger = RuleTrigger | OtherCreatureTrigger | ActorTransformEvent;

// A free use is always free of actions; the activation adds 'action'.
const FREE_OF_CHOICES = [
	'uses',
	'mana',
	'unlockedTier',
] as const satisfies readonly ItemActivationManager.FreeOf[];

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

const picksTrigger = (trigger: Trigger) => (data: Record<string, unknown>) =>
	Array.isArray(data.triggers) && data.triggers.includes(trigger);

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

function schoolField(name: keyof SpellSchoolFilter) {
	return new foundry.data.fields.BooleanField({
		required: true,
		nullable: false,
		initial: false,
		label: `${WORDS}.spellSchools.${name}.label`,
		hint: `${WORDS}.spellSchools.${name}.hint`,
	});
}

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
		items: itemRefsField({
			label: `${WORDS}.items.label`,
			hint: `${WORDS}.items.hint`,
			showWhen: (data: Record<string, unknown>) => data.uses === 'items',
		}),
		copyIfNotOwned: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.copyIfNotOwned.label`,
				hint: `${WORDS}.copyIfNotOwned.hint`,
				showWhen: (data: Record<string, unknown>) => data.uses === 'items',
			}),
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
		spellSchools: new fields.SchemaField(
			{ known: schoolField('known'), notCastThisTurn: schoolField('notCastThisTurn') },
			withWidget({
				required: true,
				nullable: false,
				label: `${WORDS}.spellSchools.label`,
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
		enemyWithin: new fields.NumberField(
			withWidget({
				required: true,
				nullable: false,
				integer: true,
				min: 0,
				initial: 0,
				label: `${WORDS}.enemyWithin.label`,
				hint: `${WORDS}.enemyWithin.hint`,
				showWhen: picksTrigger('onEnemyMiss'),
			}),
		),
		atEnemy: new fields.BooleanField(
			withWidget({
				required: true,
				nullable: false,
				initial: false,
				label: `${WORDS}.atEnemy.label`,
				hint: `${WORDS}.atEnemy.hint`,
				showWhen: picksTrigger('onEnemyMiss'),
			}),
		),
		damageMultiplier: new fields.NumberField({
			required: true,
			nullable: false,
			positive: true,
			initial: 1,
			label: `${WORDS}.damageMultiplier.label`,
			hint: `${WORDS}.damageMultiplier.hint`,
		}),
		asReaction: new fields.BooleanField({
			required: true,
			nullable: false,
			initial: false,
			label: `${WORDS}.asReaction.label`,
			hint: `${WORDS}.asReaction.hint`,
		}),
	};
}

declare namespace UseItemFreeRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

// The card of an event that has none of its own, shared by the rules that the event reaches.
const eventMoments = new WeakMap<object, CardEventMoment>();
const eventIds = new WeakMap<object, string>();

/** One id for each event, so two events of one kind at once each get their use. */
function eventIdOf(event: object): string {
	let id = eventIds.get(event);
	if (!id) {
		id = foundry.utils.randomID();
		eventIds.set(event, id);
	}
	return id;
}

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
	declare copyIfNotOwned: boolean;
	declare spellTiers: SpellTierRange;
	declare spellSchools: Required<SpellSchoolFilter>;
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
	declare enemyWithin: number;
	declare atEnemy: boolean;
	declare damageMultiplier: number;
	declare asReaction: boolean;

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
		await super.onItemActivated(context);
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

	protected override usedTriggers(): readonly string[] {
		return this.triggers;
	}

	protected override async onTrigger(fired: FiredTrigger): Promise<void> {
		switch (fired.trigger) {
			case 'onSpellCast': {
				const { context } = fired;
				if (!spellCastMatches(context.sourceItem, context.manaSpent, this.manaAtLeast)) return;
				await this.#useOnce('onSpellCast', context.card, context);
				return;
			}
			case 'onCritReceived':
				await this.#useOnce('onCritReceived', fired.context.card, fired.context);
				return;
			case 'onTurnStart': {
				const { context } = fired;
				await this.#use('onTurnStart', { host: turnHost('turnStart', context), event: context });
				return;
			}
			case 'onTurnEnd': {
				const { context } = fired;
				await this.#use('onTurnEnd', { host: turnHost('turnEnd', context), event: context });
				return;
			}
			case 'onSaveFail': {
				const { context } = fired;
				if (context.outcome !== 'fail') return;
				const eventCard = async () => ({ cardId: context.messageId });
				await this.#use('onSaveFail', { event: context, eventCard });
				return;
			}
			case 'onInitiative': {
				const { context } = fired;
				const eventCard = async () => {
					const card = await findInitiativeCard(context.combatant, context.rollId);
					return card?.id ? { cardId: card.id } : null;
				};
				await this.#use('onInitiative', { event: context, eventCard });
				return;
			}
			case 'onEnemyMiss':
				await this.#useOnMiss(fired.context);
				return;
			case 'onMinionDeath': {
				const { context } = fired;
				const host = context.cardId ? { host: { cardId: context.cardId } } : {};
				await this.#use('onMinionDeath', { event: context.death, perEvent: true, ...host });
				return;
			}
			case 'onKill':
			case 'onWound':
			case 'onRest':
			case 'onDying':
				await this.#use(fired.trigger, { event: fired.context });
				return;
		}
	}

	/** The conditions passed when the events happened, so they are not read again after an end. */
	override async onActorTransformEvent({
		actor,
		events,
		host,
		startedActorTransform,
	}: ActorTransformEventContext): Promise<void> {
		if (actor !== this.actor) return;
		for (const event of events) {
			const spares = startedActorTransform ? { sparesForm: startedActorTransform } : {};
			await this.#use(event, { host, tested: true, ...spares });
		}
	}

	/**
	 * The free use that the normal use of this item gets from this rule, while its condition is
	 * true and its pool has a charge. Null when the rule does not make it free.
	 */
	freeNormalUse(item: IdentifiedItem): ItemActivationManager.FreeUse | null {
		if (this.#how() !== 'asNormal' || this.disabled || !this.isOnActor) return null;
		const given = this.uses === 'spell' ? this.#givesSpell(item) : this.#usesItem(item);
		if (!given || this.#isCurrentActorTransform(item) || !this.test()) return null;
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

	/** A spell in the tier range, of a school the filters let through. */
	#givesSpell(item: IdentifiedItem): boolean {
		if (!isSpellInTiers(item as never, this.#tiers())) return false;
		return spellSchoolTest(this.actor as never, this.#schools())(item as never);
	}

	/** The school filters that are on. Undefined with none. */
	#schools(): SpellSchoolFilter | undefined {
		const { known = false, notCastThisTurn = false } = this.spellSchools ?? {};
		const filter: SpellSchoolFilter = {
			...(known ? { known } : {}),
			...(notCastThisTurn ? { notCastThisTurn } : {}),
		};
		return Object.keys(filter).length ? filter : undefined;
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

	/** The enemy is within Enemy within spaces of the token that saw the miss; 0 is any distance. */
	#isWithin(context: CreatureMissedContext): boolean {
		const within = this.enemyWithin ?? 0;
		if (within <= 0) return true;
		const spaces = spacesBetween(
			context.token as never,
			context.attackerToken as never,
			undefined,
			within,
		);
		return spaces <= within;
	}

	/** With Not for the current form: the item gave the actor's current Form. */
	#isCurrentActorTransform(item: IdentifiedItem): boolean {
		if (!this.notCurrentForm) return false;
		const identifier = item.identifier || item.system?.identifier || '';
		return givesCurrentActorTransform(this.actor as never, identifier);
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

	/** One use for each miss on the card: each attacker against each target, heard once. */
	async #useOnMiss(context: CreatureMissedContext): Promise<void> {
		const cardId = context.card?.id;
		if (!cardId || !this.#isWithin(context)) return;
		const attacker = (context.attackerToken as { uuid?: string } | null)?.uuid ?? '';
		const target = (context.targetActor as { uuid?: string } | null)?.uuid ?? '';
		const key = `${ruleKey(this)}:onEnemyMiss:${cardId}:${attacker}:${target}`;
		if (usedForCard.has(key) || !this.#fires('onEnemyMiss')) return;
		markUsedForCard(key);
		await this.#use('onEnemyMiss', {
			cardId,
			host: { cardId },
			event: context,
			perEvent: true,
			...(this.atEnemy && attacker ? { targets: [attacker] } : {}),
		});
	}

	#fires(trigger: Trigger, { tested = false } = {}): boolean {
		if (!this.triggers.includes(trigger) || this.#how() === 'asNormal') return false;
		if (this.uses !== 'spell' && this.#refs().length < 1) return false;
		return this.isOnActor && (tested || this.test());
	}

	#reason(trigger: Trigger): { key: string; data?: Record<string, string> } {
		if (trigger === 'onSpellCast' && this.manaAtLeast > 0) {
			return { key: `${WORDS}.reasons.onSpellCastMana`, data: { mana: String(this.manaAtLeast) } };
		}
		if (trigger === 'onEnemyMiss') {
			const within = this.enemyWithin ?? 0;
			if (within <= 0) return { key: `${WORDS}.reasons.onEnemyMissAny` };
			return { key: `${WORDS}.reasons.onEnemyMiss`, data: { spaces: String(within) } };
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
			...((this.damageMultiplier ?? 1) !== 1 ? { damageMultiplier: this.damageMultiplier } : {}),
			// A reaction costs 1 action (Core rules, Heroic Reactions).
			...(this.asReaction ? { spendsAction: true, actionCost: 1, reaction: true } : {}),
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
			...(use.targets?.length ? { targets: [...use.targets] } : {}),
		};
	}

	async #use(trigger: Trigger, use: TriggeredUse = {}): Promise<void> {
		if (!this.#fires(trigger, { tested: use.tested })) return;
		const key = [
			ruleKey(this),
			trigger,
			...(use.cardId ? [use.cardId] : []),
			...(use.perEvent && use.event ? [eventIdOf(use.event)] : []),
		].join(':');
		if (inFlight.has(key)) return;
		inFlight.add(key);
		const reason = {
			key: this.asReaction ? `${WORDS}.reactionLine` : `${WORDS}.cardLine`,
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
		const spellSchools = spellTiers ? this.#schools() : undefined;
		const notCurrentForm = !spellTiers && !!this.notCurrentForm;
		const copyIfNotOwned = this.uses === 'items' && !!this.copyIfNotOwned;
		const items = spellTiers
			? []
			: usableItemsOf(actor, this.#refs(), { notCurrentForm, copyIfNotOwned });
		if (!spellTiers && items.length < 1) return;
		const host = await this.#hostOf(use);
		if (!host) return;
		const choice = lineChoice(this.chooseOne, actor);
		await offerFreeUse(
			{
				holder: { uuid: actor.uuid, name: actor.name ?? '' },
				items: items.map((item) => ({
					identifier: item.system?.identifier ?? '',
					name: shownItemName(item),
					img: item.img ?? null,
					uuid: item.uuid,
				})),
				...(spellTiers ? { spellTiers } : {}),
				...(spellSchools ? { spellSchools } : {}),
				free: { ...this.#triggeredFree(reason, use), upcast: true },
				...(this.sameRollMode ? { sameRollMode: true } : {}),
				...(choice ? { choice } : {}),
				...(notCurrentForm ? { notCurrentForm: true } : {}),
				...(copyIfNotOwned ? { copyIfNotOwned: true } : {}),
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
	/** The tokens the use targets, by uuid. */
	targets?: readonly string[];
	/** Each event is its own use, though another of its kind is still in flight. */
	perEvent?: boolean;
}

export { UseItemFreeRule };
