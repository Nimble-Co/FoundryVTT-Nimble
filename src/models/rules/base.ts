import type { FreeUseCause, FreeUseHost, TurnPlace } from '#types/cardEvent.d.ts';
import type { EffectNode } from '#types/effectTree.js';
import type { FormulaActor, FormulaCheckOptions } from '#types/formulaReferences.d.ts';
import type { MovementRecord } from '#types/movement.js';
import type { NimbleRollData } from '#types/rollData.d.ts';
import type { ActorTransformEvent } from '#utils/actorTransformation/actorTransformEvents.js';
import getDeterministicBonus from '../../dice/getDeterministicBonus.js';
import { Predicate, type PredicateLike } from '../../etc/Predicate.js';
import { formulaWithStacks, stacksOf } from '../../utils/actor/effectStacks.js';
import { isEnemyAttacker } from '../../utils/actor/isEnemyAttacker.js';
import type { UnusableReason } from '../../utils/actorTransformation/unusableReason.js';
import type { AttackDelivery } from '../../utils/damage/attackDelivery.js';
import { firesCritTriggers } from '../../utils/reroll/firesCritTriggers.js';
import { checkFormulaReferences, ruleOwner } from '../../utils/rolls/formulaReferences.js';
import { PredicateField } from '../fields/PredicateField.js';
import type { RuleFormGroup } from './_formLayout.js';
import type { RuleItemTypes } from './_itemTypes.js';
import { type EffectParent, isEffectParent } from './_ruleParent.js';
import { actorAccumulatorPaths } from './accumulatorRegistry.js';

// Rules are re-instantiated on every data-prep cycle; dedupe the late-predicate
// warning by stable content so it fires once per session. Checked at predicate
// evaluation (not construction) so transient pre-creation instances stay silent.
// Intentionally session-lifetime and never cleared: it only ever holds one entry
// per distinct misconfigured rule, so it stays bounded by authored content.
const warnedLatePredicateRules = new Set<string>();
// Forward declarations to avoid circular dependencies
interface NimbleBaseActor extends Actor {
	getDomain(): Set<string>;
	getRollData(): NimbleRollData;
}

interface NimbleBaseItem extends Item {
	getDomain(): Set<string>;
	uuid: string;
	name: string;
	actor: NimbleBaseActor;
	sourceId: string | undefined;
	grantedBy: NimbleBaseItem | null;
	unusable?: UnusableReason | null;
}

/** The document that holds a rule in its `system.rules`. */
type RuleParentDocument = NimbleBaseItem | EffectParent;

function schema() {
	const { fields } = foundry.data;

	return {
		disabled: new fields.BooleanField({ required: true, nullable: false, initial: false }),
		id: new fields.StringField({
			required: true,
			nullable: false,
			initial: () => foundry.utils.randomID(),
		}),
		identifier: new fields.StringField({ required: true, nullable: false, initial: '' }),
		label: new fields.StringField({ required: true, nullable: false, initial: '' }),
		predicate: new PredicateField(),
		priority: new fields.NumberField({ required: true, nullable: false, initial: 1 }),
		suppressActivationCard: new fields.StringField({
			required: true,
			nullable: false,
			initial: 'auto',
			choices: ['auto', 'always', 'never'],
		}),
	};
}

declare namespace NimbleBaseRule {
	type Schema = foundry.data.fields.DataSchema & ReturnType<typeof schema>;
}

interface PreCreateArgs {
	itemSource: foundry.data.fields.SchemaField.AssignmentData<Item.Schema> & { _id?: string };
	pendingItems: Array<foundry.data.fields.SchemaField.AssignmentData<Item.Schema>>;
	tempItems: Item[];
	operation: { keepId?: boolean };
}

// Context passed to onItemUsed — fires per target when damage from an item's
// use is actually applied to that target (NOT when the roll lands). This
// ensures rules don't trigger on a hit the GM later voids.
interface ItemUsedContext {
	sourceItem: NimbleBaseItem;
	sourceActor: NimbleBaseActor;
	targetActor: NimbleBaseActor;
	card: ChatMessage | null;
	isCritical: boolean;
	isMiss: boolean;
	// A reroll discarded a crit and its rule keeps the crit's triggers. Read
	// through `firesCritTriggers`; damage and effects follow `isCritical`.
	discardedCritTriggers?: boolean;
}

// Context passed to getActivationCardNodes when a chat card renders.
interface ActivationCardContext {
	isCritical: boolean;
	isMiss: boolean;
	/** False for a card with no attack roll, which no attack outcome reaches. */
	isAttack?: boolean;
	/** The item the card was made with, when it can be found. */
	sourceItem?: { type?: string } | null;
	/** The identifier of the feature the attack was made through. */
	origin?: string;
	/** Melee or ranged; null for an attack that is neither. */
	delivery?: AttackDelivery;
}

// Context passed to onItemActivated — fires once when an item is used, regardless of
// whether it deals damage or hits. Carries the resolved target actors so rules can act
// on the activation itself (e.g. marking a quarry) rather than on an attack outcome.
interface ItemActivatedContext {
	/** Null for an Unarmed Strike, which has no item. */
	sourceItem: NimbleBaseItem | null;
	sourceActor: NimbleBaseActor;
	// Optional: self-toggle rules ignore targets; target-marking rules read them.
	// The dispatcher always populates both from the useItem hook.
	targetActors?: NimbleBaseActor[];
	targetTokens?: TokenDocument[];
	card: ChatMessage | null;
	/** A spell cast: the mana it costs. */
	manaSpent?: number;
	/** A use that a rule gave for free. */
	free?: FreeUseCause;
}

interface TurnContext {
	combat: Combat;
	combatant: Combatant;
	actor: NimbleBaseActor;
	place?: TurnPlace;
}

interface ActorHealthContext {
	actor: NimbleBaseActor;
	previousHp: number;
	currentHp: number;
	/** The card whose Apply Damage made the change. Only a death says it. */
	cardId?: string;
}

interface SaveResolvedContext {
	actor: NimbleBaseActor;
	saveType: string;
	/** `unknown`: an earlier result of this card no longer stands, and nothing settles a new one. */
	outcome: 'pass' | 'fail' | 'unknown';
	/** The save card that holds this result. */
	messageId: string;
}

interface RestContext {
	actor: NimbleBaseActor;
	restType: 'safe' | 'field';
}

/**
 * Events of a Form. The rules got them because their conditions passed when the events happened: at
 * an end, with the Form that ends. What a rule makes belongs to the actor after the event.
 */
interface ActorTransformEventContext {
	actor: NimbleBaseActor;
	events: readonly ActorTransformEvent[];
	/** The card of the action that caused the events, or the moment of their own card. */
	host: FreeUseHost;
	/** At a start or a change: the id of the effect of the Form that it started. */
	startedActorTransform?: string;
}

interface InitiativeRolledContext {
	actor: NimbleBaseActor;
	combatant: Combatant;
	/** The roll, as its Initiative card names it. */
	rollId?: string;
}

// Context passed to onEncounterEnd. Fires once per combatant when a combat
// ends (the encounterEnd rule event).
interface EncounterEndContext {
	combat: Combat;
	actor: NimbleBaseActor;
}

// Context passed to onActorDying. Fires when an actor enters the Dying state:
// dropped to 0 HP with an unfilled wound track, or the Dying condition applied
// directly. Distinct from onActorKilled (0 HP with a full wound track, or a
// monster with no wound track), which represents death rather than dying.
interface ActorDyingContext {
	actor: NimbleBaseActor;
	source: NimbleBaseItem | null;
}

// Context passed to onRoundChanged. Fires once per combatant whenever the
// combat's round counter changes, in either direction (turn advance across a
// round boundary, round buttons, or a manual tracker edit). `round` is the
// new value. Lets rules with round-stamped state react to rewinds, which
// turn events alone cannot surface.
interface RoundChangedContext {
	combat: Combat;
	actor: NimbleBaseActor;
	round: number;
}

// Context passed to onMovementFinished. Fires once per finished Movement, to the
// mover's rules and to the rules of every other actor with a token on the scene.
// `actor` and `token` are the observer whose rules are running.
interface MovementFinishedContext {
	record: MovementRecord;
	actor: NimbleBaseActor;
	token: TokenDocument;
	isMover: boolean;
}

/** An attack missed. `actor` and `token` are a creature on the scene of the attacker that saw it. */
interface CreatureMissedContext {
	actor: NimbleBaseActor;
	token: TokenDocument;
	sourceActor: NimbleBaseActor;
	attackerToken: TokenDocument;
	targetActor: NimbleBaseActor;
	/** Null for a member of a minion group. */
	sourceItem: NimbleBaseItem | null;
	card: ChatMessage;
}

/** A minion died. `actor` is a creature on its scene that heard it. */
interface MinionDiedContext {
	actor: NimbleBaseActor;
	minion: NimbleBaseActor;
	/** The card whose Apply Damage killed it. */
	cardId?: string;
	/** The death, one object for every creature that hears it. */
	death: object;
}

// Context passed to onPoolGain (a dice pool gains dice) and onChargePoolGain (a
// charge pool gains charges). Each fires only for its own kind of pool, on the
// client that changed it. `poolIdentifier` is the bare identifier, without the
// `actor:` scope prefix.
interface PoolGainContext {
	actor: NimbleBaseActor;
	poolIdentifier: string;
	poolLabel?: string;
}

/** The rule events that triggers fire on, and their contexts. */
interface TriggerEventContexts {
	onItemActivated: ItemActivatedContext;
	onAttackReceived: ItemUsedContext;
	onTurnStart: TurnContext;
	onTurnEnd: TurnContext;
	onActorKilled: ActorHealthContext;
	onActorWounded: ActorHealthContext;
	onActorDying: ActorDyingContext;
	onSaveResolved: SaveResolvedContext;
	onRest: RestContext;
	onInitiativeRolled: InitiativeRolledContext;
	onPoolGain: PoolGainContext;
	onChargePoolGain: PoolGainContext;
	onCreatureMissed: CreatureMissedContext;
	onMinionDied: MinionDiedContext;
}

type TriggerEvent = keyof TriggerEventContexts;

interface TriggerRule {
	readonly actor: unknown;
	readonly item: { uuid?: string } | null;
}

interface TriggerEntry<E extends TriggerEvent> {
	event: E;
	fires(rule: TriggerRule, context: TriggerEventContexts[E]): boolean;
}

function on<E extends TriggerEvent>(
	event: E,
	fires: TriggerEntry<E>['fires'] = () => true,
): TriggerEntry<E> {
	return { event, fires };
}

const ofActor = (rule: TriggerRule, context: { actor: unknown }) => context.actor === rule.actor;

/** Each trigger, the event it fires on, and when that event is the rule's. */
const TRIGGER_EVENTS = {
	onTurnStart: on('onTurnStart', ofActor),
	onTurnEnd: on('onTurnEnd', ofActor),
	onKill: on('onActorKilled', ofActor),
	onWound: on('onActorWounded', ofActor),
	onDying: on('onActorDying', ofActor),
	// Also the later results of the save, which can take back a fail.
	onSaveFail: on('onSaveResolved', ofActor),
	onRest: on('onRest', ofActor),
	onInitiative: on('onInitiativeRolled', ofActor),
	onInitiativeRolled: on('onInitiativeRolled', ofActor),
	onCritReceived: on(
		'onAttackReceived',
		(rule, context) =>
			context.targetActor === rule.actor &&
			firesCritTriggers(context) &&
			isEnemyAttacker(context.sourceActor, rule.actor, context.card),
	),
	onSpellCast: on(
		'onItemActivated',
		(rule, context) => context.sourceActor === rule.actor && context.sourceItem?.type === 'spell',
	),
	onActivation: on(
		'onItemActivated',
		(rule, context) => !!rule.item && context.sourceItem?.uuid === rule.item.uuid,
	),
	onCritThrough: on('onItemActivated'),
	onRangedWeaponAttack: on(
		'onItemActivated',
		(rule, context) => context.sourceActor === rule.actor,
	),
	onPoolGain: on('onPoolGain', ofActor),
	onChargePoolGain: on('onChargePoolGain', ofActor),
	onEnemyMiss: on(
		'onCreatureMissed',
		(rule, context) =>
			context.actor === rule.actor &&
			isEnemyAttacker(context.sourceActor, rule.actor, context.card),
	),
	onMinionDeath: on('onMinionDied', ofActor),
};

type TableTrigger = keyof typeof TRIGGER_EVENTS;

/** A trigger that fired, with the context of its event. */
type FiredTrigger = {
	[T in TableTrigger]: {
		trigger: T;
		context: TriggerEventContexts[(typeof TRIGGER_EVENTS)[T]['event']];
	};
}[TableTrigger];

function isTableTrigger(trigger: string): trigger is TableTrigger {
	return Object.hasOwn(TRIGGER_EVENTS, trigger);
}

function originItemOf(effect: ActiveEffect): NimbleBaseItem | null {
	if (effect.parent instanceof Item) return effect.parent as object as NimbleBaseItem;
	if (!effect.origin) return null;
	const origin = fromUuidSync(effect.origin as Parameters<typeof fromUuidSync>[0], {
		strict: false,
	});
	return origin instanceof Item ? (origin as object as NimbleBaseItem) : null;
}

// Members of NimbleBaseRule, used to type `alwaysDispatchedEvents` (statics
// inside the generic class body cannot reference the bare class name).
type RuleLifecycleEvent = keyof NimbleBaseRule;

abstract class NimbleBaseRule<
	Schema extends NimbleBaseRule.Schema = NimbleBaseRule.Schema,
	Parent extends foundry.abstract.DataModel.Any = foundry.abstract.DataModel.Any,
> extends foundry.abstract.DataModel<Schema, Parent> {
	// Class-level presentation metadata for the rules-builder UI.
	// Subclasses override with concrete values; the picker treats `'unsorted'`
	// or an empty `description` as a development-mode warning.
	static group: string = 'unsorted';

	static description: string = '';

	/** The Font Awesome icon of the rule type in the rules builder. */
	static icon: string = 'fa-solid fa-cube';

	/** Groups and order for the rules-builder form. Null keeps the flat field list. */
	static formLayout: readonly RuleFormGroup[] | null = null;

	/**
	 * Lifecycle event names this rule class must still receive when rule
	 * automation is toggled off. Reserved for events that are core plumbing
	 * with no manual fallback — flows a player cannot reproduce by hand when
	 * automation is disabled. The dispatcher skips every other event for
	 * every rule while the toggle is off. Typed against the rule's own
	 * members so a renamed or misspelled lifecycle method fails to compile.
	 */
	static alwaysDispatchedEvents: readonly RuleLifecycleEvent[] = [];

	/** False for a rule type that needs an item as its parent. The rules manager of an Active Effect refuses it. */
	static worksOnEffects: boolean = true;

	/** True for a rule type that stays on while its non-equippable object is not equipped, also stowed. The equip toggle does not switch it. */
	static worksWhileNotEquipped: boolean = false;

	/** False for a rule type that only an Active Effect can hold. The Rules Builder of an item does not offer it. */
	static worksOnItems: boolean = true;

	/** The item types where this rule works. Null is every type. The Rules Builder warns on other types. */
	static itemTypes: RuleItemTypes = null;

	/** False for a rule type that never tests its predicate. The Rules Builder does not offer one. */
	static usesPredicate: boolean = true;

	/** The item types where a rule with this data works. A rule type whose types depend on its data overrides this. */
	static itemTypesFor(_data: Record<string, unknown>): RuleItemTypes {
		// biome-ignore lint/complexity/noThisInStatic: must resolve against the calling subclass, not the base class
		return this.itemTypes;
	}

	/**
	 * The words for what an upcast raise of a number field adds (an upcast step "Raise Effect
	 * Rule"), when the field label does not say it. Null uses the field label.
	 */
	static raisedFieldLabel(_field: string, _rule: Record<string, unknown>): string | null {
		return null;
	}

	/** True when this rule class implements the prePrepareData lifecycle hook. */
	static get appliesInPrePrepareData(): boolean {
		// biome-ignore lint/complexity/noThisInStatic: must introspect the calling subclass's prototype, not the base class
		return 'prePrepareData' in this.prototype;
	}

	/**
	 * Whether a rule with the given source data evaluates its predicate during
	 * prePrepareData (before late domain tags exist). Defaults to the class-level
	 * answer. Dual-phase rules whose active phase depends on their configured
	 * value (e.g. numeric vs formula speeds) override this to inspect the data,
	 * so a formula rule that only applies in afterPrepareData is not warned about.
	 */
	static appliesInPrePrepareDataFor(_data: Record<string, unknown>): boolean {
		// biome-ignore lint/complexity/noThisInStatic: must resolve against the calling subclass, not the base class
		return this.appliesInPrePrepareData;
	}

	declare type: string;

	declare disabled: boolean;

	declare id: string;

	declare identifier: string;

	declare label: string;

	declare priority: number;

	declare suppressActivationCard: 'auto' | 'always' | 'never';

	constructor(
		source: foundry.data.fields.SchemaField.CreateData<Schema>,
		options?: { parent?: Parent; strict?: boolean },
	) {
		super(source, {
			parent: options?.parent,
			strict: options?.strict ?? true,
		} as foundry.abstract.DataModel.ConstructionContext<Parent>);

		if (this.invalid) {
			this.disabled = true;
		}
	}

	#latePredicateChecked = false;

	protected _warnOnLatePredicateKeys(): void {
		if (this.#latePredicateChecked) return;
		this.#latePredicateChecked = true;

		const Cls = this.constructor as typeof NimbleBaseRule;
		if (!Cls.appliesInPrePrepareDataFor(this as unknown as Record<string, unknown>)) return;

		// Unembedded rules (compendium/world items, pending creations) are the
		// Rules Builder's domain; its banner covers them.
		const parent = this.parentDocument;
		if (!parent?.isEmbedded) return;

		const lateKeys = (CONFIG.NIMBLE as { LATE_PREDICATE_KEYS?: readonly string[] } | undefined)
			?.LATE_PREDICATE_KEYS;
		const predicate = this.predicate as PredicateLike | undefined;
		if (!lateKeys?.length || !predicate?.size) return;

		const referenced = Predicate.extractReferencedKeys(predicate._source);
		const hits = lateKeys.filter((key) => referenced.has(key));
		if (!hits.length) return;

		// Keyed on stable content, not this.id — id-less rule sources regenerate
		// a random id on every re-instantiation.
		const dedupeKey = `${parent.uuid}:${this.type}:${hits.join(',')}`;
		if (warnedLatePredicateRules.has(dedupeKey)) return;
		warnedLatePredicateRules.add(dedupeKey);

		// eslint-disable-next-line no-console
		console.warn(
			`Nimble | Rule "${this.type}" (${this.label || this.id}) predicates on [${hits.join(', ')}], ` +
				'which are computed after prePrepareData, so the predicate will never match in that phase.',
		);
	}

	static override defineSchema(): NimbleBaseRule.Schema {
		return {
			...schema(),
		};
	}

	/** The item or Active Effect that holds this rule. Use it for the rule's identity and label. */
	get parentDocument(): RuleParentDocument {
		return this.parent as object as RuleParentDocument;
	}

	/** The creature whose rolls and data this rule changes. */
	get actor(): NimbleBaseActor {
		const parent = this.parentDocument;
		if (isEffectParent(parent)) {
			return (parent.target instanceof Actor ? parent.target : null) as object as NimbleBaseActor;
		}
		return parent.actor;
	}

	/** Whether the rule sits on a creature: its item is on an actor, or its effect changes one. */
	get isOnActor(): boolean {
		const parent = this.parentDocument;
		if (isEffectParent(parent)) return parent.target instanceof Actor;
		return parent.isEmbedded;
	}

	/** The item's own domain tags. An Active Effect adds none. */
	get parentDomain(): Set<string> {
		const parent = this.parentDocument;
		return isEffectParent(parent) ? new Set() : (parent.getDomain() ?? new Set());
	}

	/**
	 * The item that made this rule. On an Active Effect: the item that transfers it, else
	 * the item in its `origin`, which can be on another actor. Null when there is none.
	 */
	get item(): NimbleBaseItem | null {
		const parent = this.parentDocument;
		return isEffectParent(parent) ? originItemOf(parent) : parent;
	}

	/** The stacks of the effect that holds this rule (`@stacks`). 1 for an item or an effect that does not stack. */
	get stacks(): number {
		const parent = this.parentDocument;
		return isEffectParent(parent) ? (stacksOf(parent.system)?.count ?? 1) : 1;
	}

	/** The roll data a formula of this rule reads: the actor's, and `@stacks`. */
	rollData(actor: FormulaActor | null | undefined = this.actor): Record<string, unknown> {
		return { ...(actor?.getRollData?.() ?? {}), stacks: this.stacks };
	}

	/** A formula kept as text for a roll with other roll data, with `@stacks` put in. */
	withStacks(formula: string): string {
		return formulaWithStacks(formula, this.stacks);
	}

	/** The parent item of a rule type with `worksOnEffects = false`. */
	protected get parentItem(): NimbleBaseItem {
		return this.parentDocument as NimbleBaseItem;
	}

	tooltipInfo(props?: Map<string, string>): string {
		const baseProps: [string, string][] = [
			['disabled', 'boolean'],
			['label', 'string'],
			['priority', 'number'],
			['type', 'string'],
		];
		const allProps = [...baseProps, ...(props ?? new Map<string, string>())].sort((a, b) =>
			a[0].localeCompare(b[0]),
		);
		const sortedProps: Map<string, string> = new Map(allProps);

		const propData = [...sortedProps.entries()].map(
			([prop, type]) => `
        <div class="nimble-type-summary__line">
          <dt class="nimble-type-summary__property">
            ${prop}<span class="nimble-type-summary__operator">:</span>
          </dt>

          <dd class="nimble-type-summary__type-wrapper">
            <span class="nimble-type-summary__type">${type}</span>;
          </dd>
        </div>
      `,
		);

		const data = `
      <header> This rule has the following configurable properties: </header>

      <dl class="nimble-type-summary">
        <span class="nimble-type-summary__brace">{</span>

        ${propData.join('\n')}

        <span class="nimble-type-summary__brace">}</span>
      </dl>
    `;

		return data;
	}

	override validate(options: Record<string, any> = {}): boolean {
		try {
			return super.validate(options);
		} catch (err) {
			if (err instanceof foundry.data.validation.DataModelValidationError) {
				const message = err.message.replace(
					/validation errors|Joint Validation Error/,
					`validation errors on ${this.parentDocument.name} (${this.parentDocument.uuid})`,
				);
				// eslint-disable-next-line no-console
				console.warn(message);
				return false;
			}
			throw err;
		}
	}

	/**
	 * Public predicate-check entry point for callers outside the rule class.
	 * Returns `true` when the rule's predicate matches the actor's current
	 * domain (and the rule is enabled). Wraps the protected `test()` so the
	 * shape of `predicate.test()` and the disabled/predicate handling stays
	 * encapsulated.
	 */
	appliesTo(passedDomain?: string[] | Set<string>): boolean {
		return this.test(passedDomain);
	}

	/** The actor's domain with `extra` tags added, for `test`. */
	protected domainWith(extra: readonly string[]): Set<string> {
		return new Set([...(this.actor?.getDomain() ?? []), ...extra]);
	}

	protected test(passedDomain?: string[] | Set<string>): boolean {
		if (this.disabled) return false;
		// Empty predicate means "no conditions" = always pass
		if (this.predicate.size === 0) return true;

		this._warnOnLatePredicateKeys();

		const domain = new Set<string>([
			...(passedDomain ?? this.actor?.getDomain() ?? []),
			...this.parentDomain,
		]);

		return this.predicate.test(domain);
	}

	protected resolveFormula(formula: string) {
		return this.resolveFormulaFor(formula, this.actor);
	}

	/** A formula read against the roll data of the given actor, such as the one who rolled. */
	protected resolveFormulaFor(formula: string, actor: FormulaActor | null | undefined) {
		const extraRollData = { stacks: this.stacks };
		const rollData = this.rollData(actor);
		this.checkReferences(formula, actor, { rollData, extraRollData });
		return getDeterministicBonus(formula, rollData as NimbleRollData);
	}

	/** Warn the item owner about an `@` reference the actor has no value for. */
	protected checkReferences(
		formula: unknown,
		actor: FormulaActor | null | undefined = this.actor,
		options: FormulaCheckOptions = {},
	): void {
		checkFormulaReferences(formula, actor, ruleOwner(this), options);
	}

	/** A count of spaces from a formula, never below `minimum`. */
	protected resolveSpaces(formula: unknown, minimum: number): number {
		const text = String(formula ?? '').trim();
		const value = text ? Number(this.resolveFormula(text)) : 0;
		return Number.isFinite(value) ? Math.max(minimum, Math.floor(value)) : minimum;
	}

	/** Spaces a creature may move, from a formula where `@speed` is that creature's walk speed. */
	protected resolveMoveSpaces(formula: string, mover: unknown): number {
		const text = formula?.trim() ?? '';
		if (!text) return 0;
		const walk = (mover as { system?: { attributes?: { movement?: { walk?: unknown } } } } | null)
			?.system?.attributes?.movement?.walk;
		const extraRollData = { stacks: this.stacks, speed: Number(walk) || 0 };
		const rollData = { ...this.rollData(this.actor), ...extraRollData };
		this.checkReferences(text, this.actor, { rollData, extraRollData });
		const value = Number(getDeterministicBonus(text, rollData as NimbleRollData));
		return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
	}

	/** Matches dice notation: 1d6, 2d8+5, bare d20 — but not identifiers like "id6". */
	static #DICE_PATTERN = /(?<![a-zA-Z])d\d+/i;

	/** Whether the formula contains dice notation (e.g. 1d6, 2d8+5). */
	protected isDiceExpression(formula: string): boolean {
		return NimbleBaseRule.#DICE_PATTERN.test(formula);
	}

	/**
	 * Push an entry onto an accumulator array on the actor's system data,
	 * initializing the array on first use. For rules that stack entries during
	 * data prep (damageBonuses, damageReductions). Registers the path so the
	 * actor can reset the array at the start of each prepare cycle.
	 */
	protected pushToActorSystemArray<T>(path: string, entry: T): void {
		actorAccumulatorPaths.add(path);
		const { actor } = this;
		const existing = foundry.utils.getProperty(actor.system, path) as T[] | undefined;
		if (Array.isArray(existing)) {
			existing.push(entry);
			return;
		}
		foundry.utils.setProperty(actor.system, path, [entry]);
	}

	/**
	 * Add an entry to an accumulator Set on the actor's system data, creating the
	 * Set on first use. Registers the path so the actor empties it at the start of
	 * each prepare cycle, which matters for values read outside data prep.
	 */
	protected addToActorSystemSet(path: string, entry: string): void {
		actorAccumulatorPaths.add(path);
		const { actor } = this;
		const existing = foundry.utils.getProperty(actor.system, path) as Set<string> | undefined;
		if (existing instanceof Set) {
			existing.add(entry);
			return;
		}
		foundry.utils.setProperty(actor.system, path, new Set([entry]));
	}

	/**
	 * Hook called during item pre-creation. Override in subclasses to implement rule-specific logic.
	 */
	async preCreate(_args: PreCreateArgs): Promise<void> {
		// Default implementation does nothing
	}

	/**
	 * Hook called after data preparation. Override in subclasses to implement rule-specific logic.
	 */
	afterPrepareData(): void {
		// Default implementation does nothing
	}

	/** The triggers this rule acts on. The base rule calls `onTrigger` when one of them fires. */
	protected usedTriggers(): readonly string[] {
		return [];
	}

	/** One call for each trigger of this rule that fires. */
	protected async onTrigger(_fired: FiredTrigger): Promise<void> {
		// Default implementation does nothing
	}

	async #fireTriggers<E extends TriggerEvent>(
		event: E,
		context: TriggerEventContexts[E],
	): Promise<void> {
		for (const trigger of new Set(this.usedTriggers())) {
			if (!isTableTrigger(trigger)) continue;
			const entry = TRIGGER_EVENTS[trigger] as unknown as TriggerEntry<E>;
			if (entry.event !== event || !entry.fires(this, context)) continue;
			await this.onTrigger({ trigger, context } as FiredTrigger);
		}
	}

	/**
	 * Hook called after an item is used and a chat card is produced.
	 * Dispatched by ruleEventDispatch for attack-outcome triggers (onHit/onCrit/onMiss).
	 */
	async onItemUsed(_context: ItemUsedContext): Promise<void> {
		// Default implementation does nothing
	}

	/**
	 * Hook called once when an item is activated/used, before attack outcomes are known.
	 * Fires regardless of whether the item deals damage. Use for activation-time effects
	 * such as marking a target. Dispatched from the `useItem` hook.
	 */
	async onItemActivated(context: ItemActivatedContext): Promise<void> {
		await this.#fireTriggers('onItemActivated', context);
	}

	/**
	 * Hook dispatched to the TARGET actor's rules when an attack against them
	 * resolves (the defender-side counterpart of onItemUsed). A hit fires from
	 * the damage-application pipeline. A miss fires from `attackMissed`, so it
	 * does not wait for Apply Damage. A voided hit never triggers it.
	 */
	async onAttackReceived(context: ItemUsedContext): Promise<void> {
		await this.#fireTriggers('onAttackReceived', context);
	}

	/** Hook called once at the start of a combatant's turn, on the active GM. */
	async onTurnStart(context: TurnContext): Promise<void> {
		await this.#fireTriggers('onTurnStart', context);
	}

	/** Hook called once at the end of a combatant's turn, on the active GM. */
	async onTurnEnd(context: TurnContext): Promise<void> {
		await this.#fireTriggers('onTurnEnd', context);
	}

	/** Hook called when an actor's HP drops to 0 or below. */
	async onActorKilled(context: ActorHealthContext): Promise<void> {
		await this.#fireTriggers('onActorKilled', context);
	}

	/** Hook called when an actor takes a wound (bloodied / lastStand transition). */
	async onActorWounded(context: ActorHealthContext): Promise<void> {
		await this.#fireTriggers('onActorWounded', context);
	}

	/**
	 * Hook called when an actor's HP goes up, from any source. Temp HP does not
	 * count, nor HP that only follows a higher max HP.
	 */
	async onActorHealed(_context: ActorHealthContext): Promise<void> {
		// Default implementation does nothing
	}

	/** Hook called when a saving throw resolves. */
	async onSaveResolved(context: SaveResolvedContext): Promise<void> {
		await this.#fireTriggers('onSaveResolved', context);
	}

	/** Hook called when an actor completes a rest. */
	async onRest(context: RestContext): Promise<void> {
		await this.#fireTriggers('onRest', context);
	}

	/** Hook called when the actor transforms, changes form, or returns to its normal form. */
	async onActorTransformEvent(_context: ActorTransformEventContext): Promise<void> {
		// Default implementation does nothing
	}

	/** Hook called when an actor rolls initiative. */
	async onInitiativeRolled(context: InitiativeRolledContext): Promise<void> {
		await this.#fireTriggers('onInitiativeRolled', context);
	}

	/** Hook called once per combatant when a combat ends. */
	async onEncounterEnd(_context: EncounterEndContext): Promise<void> {
		// Default implementation does nothing
	}

	/** Hook called when an actor enters the Dying state (0 HP, wounds below max). */
	async onActorDying(context: ActorDyingContext): Promise<void> {
		await this.#fireTriggers('onActorDying', context);
	}

	/** Hook called once per combatant when the combat's round counter changes. */
	async onRoundChanged(_context: RoundChangedContext): Promise<void> {
		// Default implementation does nothing
	}

	/** Hook called once per finished token Movement, on the mover and on every observer. */
	async onMovementFinished(_context: MovementFinishedContext): Promise<void> {
		// Default implementation does nothing
	}

	/** Hook called when one of the actor's dice pools gains dice, on the client that changed it. */
	async onPoolGain(context: PoolGainContext): Promise<void> {
		await this.#fireTriggers('onPoolGain', context);
	}

	/** Hook called when one of the actor's charge pools gains charges, on the client that changed it. */
	async onChargePoolGain(context: PoolGainContext): Promise<void> {
		await this.#fireTriggers('onChargePoolGain', context);
	}

	/** Hook called on the active GM when another creature on the actor's scene misses an attack. */
	async onCreatureMissed(context: CreatureMissedContext): Promise<void> {
		await this.#fireTriggers('onCreatureMissed', context);
	}

	/** Hook called on the active GM when a minion on the actor's scene dies. */
	async onMinionDied(context: MinionDiedContext): Promise<void> {
		await this.#fireTriggers('onMinionDied', context);
	}

	/**
	 * Called by the chat card renderer when an activation card resolves, for every
	 * rule on the speaker actor. Returns zero or more EffectNode entries to inject
	 * into the card's render tree — surfaces rule-driven outcomes (e.g. a
	 * rule-derived ConditionNode) in the card regardless of automation settings.
	 */
	getActivationCardNodes(_context: ActivationCardContext): EffectNode[] {
		// Default implementation contributes no nodes
		return [];
	}

	/**
	 * A rule returns `true` when the item's default activation card is
	 * redundant (e.g. a manual dice spend posts its own chat message). The
	 * builder-editable `suppressActivationCard` envelope field takes
	 * precedence; `auto` defers to the rule class's own behavior via
	 * `_autoSuppressesActivationCard()`. Each rule resolves independently —
	 * the card is suppressed when any enabled rule resolves `true`. The card
	 * is only ever suppressed when the activation itself has nothing to show —
	 * no rolls and no effect nodes.
	 *
	 * The `auto` branch only suppresses because the rule's activation flow
	 * posts replacement output, so the card may only be dropped when that flow
	 * is guaranteed to run: either rule automation is enabled, or the class
	 * declares `onItemActivated` in `alwaysDispatchedEvents` (dispatched
	 * regardless of the toggle). An explicit `always` has no replacement flow
	 * to wait on, so it ignores that gate.
	 */
	suppressesActivationCard({
		automationEnabled = true,
	}: {
		automationEnabled?: boolean;
	} = {}): boolean {
		if (this.suppressActivationCard === 'always') return true;
		if (this.suppressActivationCard === 'never') return false;
		const Cls = this.constructor as typeof NimbleBaseRule;
		const activationFlowRuns =
			automationEnabled || Cls.alwaysDispatchedEvents.includes('onItemActivated');
		return activationFlowRuns && this._autoSuppressesActivationCard();
	}

	/** The `auto` branch of `suppressesActivationCard()`. Subclasses whose
	 *  activation flow posts its own chat output override this, not the
	 *  public method. */
	protected _autoSuppressesActivationCard(): boolean {
		return false;
	}

	override toString() {
		const data = this.toJSON();
		return JSON.stringify(data, null, 2);
	}
}

export {
	NimbleBaseRule,
	type RuleParentDocument,
	type PreCreateArgs,
	type ItemUsedContext,
	type ItemActivatedContext,
	type TurnContext,
	type ActorHealthContext,
	type SaveResolvedContext,
	type RestContext,
	type ActorTransformEventContext,
	type InitiativeRolledContext,
	type ActivationCardContext,
	type FiredTrigger,
	type EncounterEndContext,
	type ActorDyingContext,
	type RoundChangedContext,
	type MovementFinishedContext,
	type PoolGainContext,
	type CreatureMissedContext,
	type MinionDiedContext,
};
