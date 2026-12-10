import type { DeepPartial, InexactPartial } from 'fvtt-types/utils';
import { createSubscriber } from 'svelte/reactivity';
import type { NimbleActiveEffect } from '#documents/activeEffect/activeEffect.js';
import { AFTER_RULES_PHASE } from '#documents/activeEffect/multiplyDownChange.js';
import { SYSTEM_ID, systemHookName } from '#system';
import type { AbilityKeyType } from '#types/abilityKey.d.ts';
import type { RollDialogType } from '#types/components/CheckRollDialog.d.ts';
import type { ConditionRollMode } from '#types/conditionRollMode.d.ts';
import type { MarkedActor } from '#types/marks.d.ts';
import type { PreparedUse } from '#types/preparedUse.d.ts';
import type { SaveKeyType } from '#types/saveKey.d.ts';
import { type ArmoredActor, actorArmorType } from '#utils/actor/actorArmorType.js';
import { prepareChargedUse } from '#utils/useItemFree/chargedUse.js';
import { withFreeNormalUse } from '#utils/useItemFree/freeNormalUse.js';
import { STATUS_EFFECT_IDS } from '../../config/registerConditionsConfig.js';
import { NimbleRoll } from '../../dice/NimbleRoll.js';
import { actorAccumulatorPaths } from '../../models/rules/accumulatorRegistry.js';
import { getAdjacencySyncEnabled } from '../../settings/adjacencySettings.js';
import { isMovementTrackingAutomationEnabled } from '../../settings/automationSettings.js';
import { type ConcentratingActor, heldConcentrations } from '../../utils/actor/concentration.js';
import {
	conditionsMadeDormant,
	type DormantConditionData,
	dormantStatuses,
	isDormantConditionRule,
	refreshDormantTokenStatuses,
} from '../../utils/actor/dormantConditions.js';
import { giveWounds } from '../../utils/actor/giveWounds.js';
import { markerEffectIds } from '../../utils/actor/markLifecycle.js';
import {
	applyActorTransformMaxHp,
	type HpActor,
} from '../../utils/actorTransformation/applyActorTransformMaxHp.js';
import {
	applyActorTransformNumbers,
	type NumberedActor,
} from '../../utils/actorTransformation/applyActorTransformNumbers.js';
import {
	type AssignedToken,
	assignOwnTokenSize,
} from '../../utils/actorTransformation/assignOwnTokenSize.js';
import {
	type ActorTransformHolder,
	type CurrentActorTransform,
	currentActorTransform,
} from '../../utils/actorTransformation/currentActorTransform.js';
import { endActorTransformation } from '../../utils/actorTransformation/endActorTransformation.js';
import type { TransformedActor } from '../../utils/actorTransformation/finishEnds.js';
import { rulesThatRun } from '../../utils/actorTransformation/rulesThatRun.js';
import type { TokenSize } from '../../utils/actorTransformation/tokenSize.js';
import {
	prepareUnusable,
	type UnusableReason,
} from '../../utils/actorTransformation/unusableReason.js';
import { populateChargePoolTags } from '../../utils/chargePool/chargePoolTags.js';
import { currentDamageCard, damageCardOption } from '../../utils/damage/damageCard.js';
import { damageCardIsAttack } from '../../utils/damage/damageCardIsAttack.js';
import { damageCardIsCritical } from '../../utils/damage/damageCardIsCritical.js';
import { populateDicePoolTags } from '../../utils/dicePool/dicePoolTags.js';
import localize from '../../utils/localize.js';
import { getSpacesMovedThisTurn } from '../../utils/movement/getSpacesMovedThisTurn.js';
import parseMonsterLevel from '../../utils/parseMonsterLevel.js';
import { prepareReplaced } from '../../utils/replacedFeature/prepareReplaced.js';
import {
	type CheckCardRerollData,
	checkCardRerollData,
	createCheckCard,
} from '../../utils/reroll/checkCardRollTarget.js';
import type { RerollingActor } from '../../utils/reroll/rerollEntries.js';
import { appliedConditionRollModes } from '../../utils/rolls/appliedConditionRollModes.js';
import calculateRollMode from '../../utils/rolls/calculateRollMode.js';
import { conditionRollModes } from '../../utils/rolls/conditionRollModes.js';
import getRollFormula from '../../utils/rolls/getRollFormula.js';
import { initiativeCardData } from '../../utils/rolls/initiativeCard.js';
import toMessageMode from '../../utils/rolls/toMessageMode.js';
import { ADJACENCY_QUALIFIER } from '../../utils/tokens/tokenAdjacency.js';
import { resolveWouldDropToZero } from '../../utils/wounds/wouldDropToZero.js';
import { woundSourceOfCard } from '../../utils/wounds/woundSource.js';
import GenericDialog from '../dialogs/GenericDialog.svelte.js';
import type { ActorRollOptions, CheckRollDialogData, SystemActorTypes } from './actorInterfaces.ts';
import { conditionRollOptions } from './conditionRollOptions.js';
import { promptForConcentrationToEnd } from './endOneConcentration.js';
import { HP_SCROLLING_TEXT_COLORS } from './hpScrollingTextColors.ts';
import { MONSTER_ACTOR_TYPES, type MonsterActorType } from './monsterActorTypes.js';

export type { ActorRollOptions, CheckRollDialogData, SystemActorTypes };

// Forward declarations to avoid circular dependencies
import type { SystemItemTypes } from '../item/itemInterfaces.js';

interface NimbleBaseItem extends Item {
	// Items in an actor's embedded collection are always stored, so these are non-null.
	id: string;
	_id: string;
	uuid: string;
	rules: RulesManagerInterface;
	identifier: string;
	hasMacro?: boolean;
	unusable?: UnusableReason | null;
	prepareUse?(options?: Record<string, unknown>): Promise<PreparedUse | null>;
	prepareActorData?(): void;
	isType<TypeName extends SystemItemTypes>(
		type: TypeName,
	): this is NimbleBaseItem & {
		type: TypeName;
		system: TypeName extends keyof DataModelConfig['Item']
			? InstanceType<DataModelConfig['Item'][TypeName]>
			: object;
	};
}

/** Base system data that all actor types share */
interface BaseActorSystemData {
	attributes: {
		hp: {
			value: number;
			max: number;
			temp: number;
		};
		sizeCategory?: string;
		initiative?: {
			mod: number;
		};
	};
	abilities?: Record<string, { mod: number; defaultRollMode?: number }>;
	details?: { level?: unknown };
	savingThrows?: Record<string, { mod: number; defaultRollMode?: number }>;
}

interface HpSnapshot {
	value: number;
	max: number;
	temp: number;
}

/** The HP before damage or a change by hand that would bring them from above 0 to 0. */
interface ZeroHpDrop {
	value: number;
	max: number;
	temp: number;
	nextTemp: number;
	/** Null for a change by hand. */
	damageAmount: number | null;
	/** What `@damageTaken` reads; more than `damageAmount` for the extra damage after a Form. */
	taken: number | null;
	cardId: string | null;
	/** Temp HP take the damage first. */
	useTemp: boolean;
}

/** What `damage` does to these HP: temp HP first when `useTemp`, then HP, not below 0. */
function damageOn(hp: { value: number; temp: number }, damage: number, useTemp: boolean) {
	const absorbedByTemp = useTemp ? Math.min(hp.temp, damage) : 0;
	const remaining = damage - absorbedByTemp;
	return {
		nextTemp: hp.temp - absorbedByTemp,
		remaining,
		nextHp: Math.max(hp.value - remaining, 0),
	};
}

/** Whether the damage takes HP from above 0 to 0. */
const dropsToZero = (value: number, hit: ReturnType<typeof damageOn>) =>
	hit.nextHp === 0 && value > 0 && hit.remaining > 0;

interface HpTrackingOptions {
	nimble?: {
		previousHp?: HpSnapshot;
		previousWounds?: number;
		hpFollowingMax?: number;
	};
}

interface InitiativeRollData {
	rollFormula: string;
	rollMode: number;
	visibilityMode?: string | undefined;
	conditionRollModes?: ConditionRollMode[];
}

type HpScrollingEffectType = keyof typeof HP_SCROLLING_TEXT_COLORS;

function toFiniteInteger(value: unknown): number {
	const numericValue = Number(value);
	if (!Number.isFinite(numericValue)) return 0;
	return Math.floor(numericValue);
}

function toSignedIntegerString(value: number): string {
	const integerValue = Math.trunc(value);
	if (integerValue >= 0) return `+${integerValue}`;
	return `${integerValue}`;
}

// These conditions have tags of their own, with rules of their own.
const OWN_TAGS = new Set<string>([STATUS_EFFECT_IDS.bloodied, STATUS_EFFECT_IDS.concentration]);

/**
 * The conditions a creature with these statuses has, for its `self:` and
 * `target:` tags: each condition among the statuses, and the conditions it
 * counts as (Stunned counts as Incapacitated, not the reverse).
 */
function conditionTags(statuses: ReadonlySet<string>): Set<string> {
	const conditions = (CONFIG.NIMBLE?.conditions ?? {}) as Record<string, string>;
	const aliases = (CONFIG.NIMBLE?.conditionCountsAs ?? {}) as Record<
		string,
		readonly string[] | undefined
	>;
	const found = new Set<string>();
	for (const status of statuses) {
		if (!(status in conditions)) continue;
		found.add(status);
		for (const alias of aliases[status] ?? []) found.add(alias);
	}
	for (const own of OWN_TAGS) found.delete(own);
	return found;
}

// @ts-expect-error TS2321: comparing the generic subclass `NimbleBaseActor<ActorType>` against
// the generic `Actor<ActorType>` base exceeds v14 fvtt-types' instantiation-depth limit. This is
// a type-checker depth ceiling, not a real type error; `system` still resolves correctly per subtype.
class NimbleBaseActor<
	ActorType extends SystemActorTypes = SystemActorTypes,
> extends Actor<ActorType> {
	declare type: ActorType;

	declare initialized: boolean;

	/** The dormant Foundry statuses of the last prepare, to refresh the tokens when they change. */
	declare _dormantSpecialStatuses?: ReadonlySet<string>;

	declare rules: NimbleBaseRule[];

	declare items: foundry.abstract.EmbeddedCollection<
		NimbleBaseItem & Item.Stored,
		Actor.Implementation
	>;

	#subscribe: ReturnType<typeof createSubscriber>;
	#lastHpSnapshot: HpSnapshot | null = null;

	/** Made by `prepareBaseData`. A field value would replace the tags of the first preparation. */
	declare tags: Set<string>;

	// *************************************************
	constructor(data: Actor.CreateData<ActorType>, context?: Actor.ConstructionContext) {
		super(data, context);
		this.tags ??= new Set();
		this.#lastHpSnapshot = this.#getCurrentHpSnapshot();

		this.#subscribe = createSubscriber((update) => {
			// A write with `diff: false` changes the actor too, as at the start of a Form.
			const updateActorHook = Hooks.on('updateActor', (triggeringDocument) => {
				if (triggeringDocument._id === this.id) {
					update();
				}
			});

			const embeddedItemHooks = {
				create: Hooks.on('createItem', (doc) => {
					if (this._ownsEmbeddedDocument(doc)) update();
				}),
				delete: Hooks.on('deleteItem', (doc) => {
					if (this._ownsEmbeddedDocument(doc)) update();
				}),
				update: Hooks.on('updateItem', (doc, _change, { diff }) => {
					if (diff === false) return;
					if (this._ownsEmbeddedDocument(doc)) update();
				}),
			};

			// Active Effects change derived data without touching the actor or any
			// item: applying a condition re-runs data prep, and predicated rules
			// (skill, damage and roll-mode bonuses gated on `self:` domain tags)
			// resolve differently afterwards. Without these, the new numbers only
			// appear once the sheet is reopened.
			const effectHooks = {
				create: Hooks.on('createActiveEffect', (doc) => {
					if (this._ownsEmbeddedDocument(doc)) update();
				}),
				delete: Hooks.on('deleteActiveEffect', (doc) => {
					if (this._ownsEmbeddedDocument(doc)) update();
				}),
				update: Hooks.on('updateActiveEffect', (doc, _change, { diff }) => {
					if (diff === false) return;
					if (this._ownsEmbeddedDocument(doc)) update();
				}),
			};

			// The world's language names are not actor data, so a change to them sends no actor hook.
			// @ts-expect-error Custom hook
			const languagesHook = Hooks.on(systemHookName('languagesChanged'), () => update());

			return () => {
				Hooks.off('updateActor', updateActorHook);
				// @ts-expect-error Custom hook
				Hooks.off(systemHookName('languagesChanged'), languagesHook);
				Hooks.off('createItem', embeddedItemHooks.create);
				Hooks.off('deleteItem', embeddedItemHooks.delete);
				Hooks.off('updateItem', embeddedItemHooks.update);
				Hooks.off('createActiveEffect', effectHooks.create);
				Hooks.off('deleteActiveEffect', effectHooks.delete);
				Hooks.off('updateActiveEffect', effectHooks.update);
			};
		});
	}

	/**
	 * Whether an embedded document contributes to this actor's data — an owned
	 * item, an effect applied to the actor itself, or an effect granted by one of
	 * its items.
	 *
	 * Compared by document identity, not by id: an unlinked token's synthetic
	 * actor carries the base actor's id, so an id check would fire this actor's
	 * subscriber for documents belonging to any token derived from it. Identity
	 * also removes the need to match on `documentName` string literals — only a
	 * document whose parent chain reaches this exact document can affect it.
	 */
	protected _ownsEmbeddedDocument(doc: unknown): boolean {
		const parent = (doc as { parent?: { parent?: unknown } | null } | null)?.parent;
		if (!parent) return false;
		return parent === (this as unknown) || parent.parent === (this as unknown);
	}

	static override async createDialog(
		data?: DeepPartial<Actor.CreateData & Record<string, unknown>>,
		context?: InexactPartial<{
			parent: Actor.Implementation['parent'] | null;
			pack: string | null;
			types: string[];
			icon: string;
			width: number;
		}>,
	): Promise<Actor.Stored | null | undefined> {
		const { parent, pack, types } = context ?? {};

		// Use folder from Foundry data if provided, otherwise fall back to the active folder in the sidebar
		const folderId =
			(data?.folder as string | null | undefined) ??
			(ui.actors as unknown as { folder?: { id?: string } | null })?.folder?.id ??
			null;

		const { default: ActorCreationDialog } = await import(
			'../dialogs/ActorCreationDialog.svelte.js'
		);
		const dialog = new ActorCreationDialog(
			{
				...data,
				folder: folderId,
				parent,
				pack,
				types,
			},
			{ parent: (parent ?? null) as null, pack: (pack ?? null) as null },
		);

		return dialog.render(true) as object as Promise<Actor.Stored | null | undefined>;
	}

	/** ------------------------------------------------------ */
	/**                    Type Helpers                        */
	/** ------------------------------------------------------ */
	isType<TypeName extends SystemActorTypes>(type: TypeName): this is NimbleBaseActor<TypeName> {
		return type === (this.type as SystemActorTypes);
	}

	/**
	 * Convert this monster between the standard (`npc`), `minion`, `soloMonster` and
	 * `companion` subtypes, preserving its name, items, and shared system data. Fields that don't
	 * exist on the target subtype (e.g. an NPC's flunky flag) are dropped by the data
	 * model when the type changes.
	 */
	async convertMonsterType(targetType: MonsterActorType): Promise<this | undefined> {
		if (!MONSTER_ACTOR_TYPES.includes(this.type as MonsterActorType)) {
			throw new Error(`Cannot convert actor of type "${this.type}" to a monster subtype.`);
		}

		if (!MONSTER_ACTOR_TYPES.includes(targetType)) {
			throw new Error(`Cannot convert a monster to invalid target type "${targetType}".`);
		}

		if (this.type === targetType) return this;

		// Changing a Document's type requires force-replacing the system field —
		// Foundry refuses to recursively diff system data across a schema change
		// ("...can be changed only if the system field is force-replaced..."). Passing
		// the current system source with diff/recursion disabled lets the target data
		// model keep shared fields and drop any that don't exist on the new subtype.
		const updateData = {
			type: targetType,
			system: (this.system as { toObject(): object }).toObject(),
		} as unknown as Parameters<this['update']>[0];

		const updated = (await this.update(updateData, { diff: false, recursive: false })) as
			| this
			| undefined;

		// The monster sheet renders different markup per subtype, so close any open
		// sheet to force a clean re-render the next time it's opened.
		await this.sheet?.close();

		return updated;
	}

	/** ------------------------------------------------------ */
	/**                       Getters                          */
	/** ------------------------------------------------------ */
	get conditionsMetadata() {
		return game.nimble.conditions.getMetadata(this);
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

	/** ------------------------------------------------------ */
	/**                   Data Preparation                     */
	/** ------------------------------------------------------ */
	protected override _initialize(options?: Record<string, unknown>) {
		this.initialized = false;

		super._initialize(options);
	}

	/**
	 * Template method — subclasses extend the prepare cycle through
	 * `_onBeforePrepareData` / `_onAfterPrepareData` rather than overriding
	 * `prepareData`, so the re-entry guard below can never be bypassed.
	 */
	override prepareData(): void {
		// A bare prepareData() with no _initialize() in between reuses the same
		// `system` object, so every rule hook would run a second time on top of
		// already-derived values. Rules that read-modify-write their target
		// (skill, ability and save bonuses, speeds, wounds, hit dice) would stack
		// twice. Re-initialize instead: that restores `system` from source and
		// drives exactly one clean cycle through this method.
		if (this.initialized) {
			// Only once documents are ready, though: before that `_initialize` returns
			// without calling `_safePrepareData` (client-document.mjs), so resetting
			// during `init`/`setup` would strip `system` back to source and never
			// re-derive it. Leaving the already-derived data alone is the safe answer.
			// Cast: the flag is internal, so fvtt-types does not declare it.
			if ((game as unknown as { _documentsReady?: boolean })._documentsReady) this.reset();
			return;
		}

		this.initialized = true;
		this._onBeforePrepareData();
		super.prepareData();

		// Defence in depth for the guard above: rule accumulators live on the
		// `system` object, so a prepare cycle that somehow reused one would
		// duplicate every afterPrepareData push below.
		for (const path of actorAccumulatorPaths) {
			const current = foundry.utils.getProperty(this.system, path);
			if (current === undefined) continue;
			foundry.utils.setProperty(this.system, path, current instanceof Set ? new Set() : []);
		}

		// Call Rule Hooks
		this.rules.forEach((rule) => {
			rule.afterPrepareData?.();
		});

		this.applyActiveEffects(AFTER_RULES_PHASE as never);

		this._onAfterPrepareData();
		applyActorTransformNumbers(this as unknown as NumberedActor);
	}

	/** Subclass hook, before core data preparation. Reset memoized state here. */
	protected _onBeforePrepareData(): void {}

	/** Subclass hook, after the `afterPrepareData` rule sweep and the changes after the rules. */
	protected _onAfterPrepareData(): void {}

	override prepareBaseData(): void {
		super.prepareBaseData();

		// Resets
		this.tags = new Set();
		this._populateBaseTags();
	}

	_populateBaseTags(): void {
		const dispositions = foundry.utils.invertObject(CONST.TOKEN_DISPOSITIONS);
		this.tags.add(
			`disposition:${dispositions[this.prototypeToken.disposition]?.toLowerCase() ?? 'neutral'}`,
		);
	}

	/** The Form that this preparation found. */
	declare _preparedActorTransform?: CurrentActorTransform | null;

	override applyActiveEffects(phase: Parameters<Actor['applyActiveEffects']>[0]): void {
		// Core reads in this phase which effects of the items are on, and that reads the items' field.
		if (phase === 'initial') {
			this._preparedActorTransform = prepareUnusable(this as never);
			prepareReplaced(this.items as never);
		}
		super.applyActiveEffects(phase);
	}

	override prepareEmbeddedDocuments(): void {
		super.prepareEmbeddedDocuments();

		// Not with the base tags: an effect can change the size in its initial phase.
		const { sizeCategory } = (this.system as unknown as BaseActorSystemData).attributes;
		if (sizeCategory) this.tags.add(`size:${sizeCategory}`);

		this._preparePropagatedItemData();
	}

	protected _preparePropagatedItemData(): void {
		for (const item of this.items) {
			item.prepareActorData?.();
		}

		this.rules = this.prepareRules();
	}

	/** The rules of the actor's items, and of the Active Effects that change the actor now. */
	protected prepareRules() {
		const holder = this as unknown as ActorTransformHolder;
		const itemRules = this.items.contents.flatMap((i) =>
			rulesThatRun(holder, i, i.rules.values(), this._preparedActorTransform),
		);
		const effectRules = [...this.allApplicableEffects()].flatMap((effect) => {
			const { rules, modifiesActor } = effect as NimbleActiveEffect;
			return modifiesActor && rules ? [...rules.values()] : [];
		});
		return [...itemRules, ...effectRules]
			.filter((r) => !r.disabled)
			.sort((a, b) => a.priority - b.priority);
	}

	override prepareDerivedData(): void {
		super.prepareDerivedData();

		// Derived values that domain tags depend on (e.g. character hp.max) must be
		// final before _populateDerivedTags() runs.
		this._prepareEarlyDerivedData();
		applyActorTransformMaxHp(this as unknown as HpActor);

		// Populate derived tags before rules run so predicates can evaluate against them
		this._populateDerivedTags();
		this._makeConditionsDormant();

		// Call rule hooks
		this.rules.forEach((rule) => {
			rule.prePrepareData?.();
		});
	}

	/**
	 * A condition that Condition Immunity makes dormant stays on and does nothing: it gives no tags,
	 * its own rules do not run, and Foundry does not see the status.
	 */
	_makeConditionsDormant(): void {
		const system = this.system as unknown as DormantConditionData;
		const statuses = (this.statuses as Set<string> | undefined) ?? new Set<string>();
		system.dormantImmunities = conditionsMadeDormant(this.rules ?? []);
		const effects = (this.appliedEffects ?? []) as Iterable<ActiveEffect>;
		const dormant = dormantStatuses(statuses, system.dormantImmunities, effects);
		system.dormantConditions = dormant;
		if (dormant.size) {
			const working = conditionTags(
				new Set([...statuses].filter((status) => !dormant.has(status))),
			);
			for (const condition of conditionTags(statuses)) {
				if (working.has(condition)) continue;
				this.tags.delete(`self:${condition}`);
				this.tags.delete(`target:${condition}`);
			}
			this.rules = this.rules.filter((rule) => !isDormantConditionRule(rule, dormant));
		}
		this._dormantSpecialStatuses = refreshDormantTokenStatuses(
			this,
			dormant,
			this._dormantSpecialStatuses,
		);
	}

	/** Compute derived values that _populateDerivedTags() reads. Subclass hook. */
	protected _prepareEarlyDerivedData(): void {}

	_populateDerivedTags(): void {
		const sysData = this.system as unknown as BaseActorSystemData;
		const hpVal = sysData.attributes.hp.value;
		const hpMax = sysData.attributes.hp.max;

		// Self-state and target-state tags — derived from status effects.
		// actor.statuses is the canonical source: Foundry syncs it with ActiveEffects,
		// and the system's condition toggle (registerConditionsConfig) round-trips through it.
		const statuses = this.statuses as Set<string> | undefined;
		if (statuses) {
			const isDying = statuses.has(STATUS_EFFECT_IDS.dying);

			// self:dying = PC/Hero at 0 HP with wounds remaining (the dying condition)
			if (isDying) {
				this.tags.add('self:dying');
			}
			// self:lastStand = Solo/Legendary monster at 0 HP, triggers phase change.
			// Intentionally NOT mutually exclusive with bloodied — lastStand monsters
			// are still at very low HP, and content authors targeting "bloodied"
			// likely want the bonus to apply to lastStand monsters too.
			if (statuses.has(STATUS_EFFECT_IDS.lastStand)) {
				this.tags.add('self:lastStand');
			}
			// Bloodied: check status (canonical) OR HP threshold (failsafe if status
			// and HP get out of sync, e.g. a code path modifies HP without toggling).
			// Mutually exclusive with dying per #579 — dying is its own state, not
			// "extra bloodied". An actor at 0 HP would otherwise match both via the
			// status (if the system also flags bloodied when wounded out).
			if (
				!isDying &&
				(statuses.has(STATUS_EFFECT_IDS.bloodied) || (hpMax > 0 && hpVal > 0 && hpVal <= hpMax / 2))
			) {
				this.tags.add('self:bloodied');
				this.tags.add('target:bloodied');
			}
			if (statuses.has(STATUS_EFFECT_IDS.concentration)) {
				this.tags.add('self:concentrating');
				this.tags.add('target:concentrating');
			}
			for (const condition of conditionTags(statuses)) {
				this.tags.add(`self:${condition}`);
				this.tags.add(`target:${condition}`);
			}
		}

		const form = currentActorTransform(this as unknown as ActorTransformHolder);
		if (form) {
			this.tags.add('self:transformed');
			if (form.identifier) this.tags.add(`self:form:${form.identifier}`);
		}
		if (sysData.attributes.sizeCategory) {
			this.tags.add(`self:size:${sysData.attributes.sizeCategory}`);
			this.tags.add(`target:size:${sysData.attributes.sizeCategory}`);
		}
		// Monster armor: a monster's own, or the creature's that a Form gives a hero. A hero's own armor is
		// the armor it wears.
		const armorType = actorArmorType(this as unknown as ArmoredActor);
		if (armorType) {
			this.tags.add(`self:armor:${armorType}`);
			this.tags.add(`target:armor:${armorType}`);
		}

		if (hpMax > 0 && hpVal >= hpMax) {
			this.tags.add('self:fullHp');
		}

		if (getAdjacencySyncEnabled()) {
			const adjacency = this.getFlag(SYSTEM_ID, 'adjacency') as
				| {
						enemiesAdjacentCount?: number;
						hasMostAdjacentEnemies?: boolean;
						alliesAdjacentCount?: number;
						hasMostAdjacentAllies?: boolean;
				  }
				| undefined;

			if (adjacency) {
				const {
					enemiesAdjacentCount: count,
					hasMostAdjacentEnemies: hasMost,
					alliesAdjacentCount: allyCount,
					hasMostAdjacentAllies: hasMostAllies,
				} = adjacency;

				if (typeof count === 'number' && count > 0) {
					this.tags.add(`enemiesAdjacent:${count}`);
				}

				if (hasMost) {
					this.tags.add(`enemiesAdjacent:${ADJACENCY_QUALIFIER.MOST}`);
				}

				if (typeof allyCount === 'number' && allyCount > 0) {
					this.tags.add(`alliesAdjacent:${allyCount}`);
				}

				if (hasMostAllies) {
					this.tags.add(`alliesAdjacent:${ADJACENCY_QUALIFIER.MOST}`);
				}
			}
		}

		if (isMovementTrackingAutomationEnabled()) {
			const spacesMovedThisTurn = getSpacesMovedThisTurn(this);
			if (spacesMovedThisTurn !== null) this.tags.add(`spacesMovedThisTurn:${spacesMovedThisTurn}`);
		}

		populateDicePoolTags(
			this as unknown as {
				flags?: unknown;
				items?: { contents: Array<{ flags?: unknown }> };
			},
			this.tags,
		);

		populateChargePoolTags(
			this as unknown as {
				flags?: unknown;
				items?: { contents: Array<{ flags?: unknown }> };
			},
			this.tags,
		);
	}

	/** ------------------------------------------------------ */
	/**                    Config Methods                      */
	/** ------------------------------------------------------ */

	async configureSavingThrows() {
		const { default: ActorSavingThrowConfigDialog } = await import(
			'../../view/dialogs/ActorSavingThrowConfigDialog.svelte'
		);

		const uniqueId = `configure-saves-${this.id}`;
		const dialog = GenericDialog.getOrCreate(
			`${this.name}: Configure Saves`,
			ActorSavingThrowConfigDialog,
			{ document: this },
			{ classes: ['nimble-window'], icon: 'fa-solid fa-shield', width: 600, uniqueId },
		);

		await dialog.render(true);
	}

	/** ------------------------------------------------------ */
	/**                Data Update Helpers                     */
	/** ------------------------------------------------------ */
	#getCurrentHpSnapshot(): HpSnapshot {
		const systemData = this.system as unknown as BaseActorSystemData | undefined;
		const hpData = systemData?.attributes?.hp ?? { value: 0, max: 0, temp: 0 };
		return {
			value: Math.max(0, toFiniteInteger(hpData.value)),
			max: Math.max(0, toFiniteInteger(hpData.max)),
			temp: Math.max(0, toFiniteInteger(hpData.temp)),
		};
	}

	#emitHpChangeScrollingText(changes: { hp: number; temp: number; total: number }): void {
		let effectType: HpScrollingEffectType | null = null;
		let effectValue = 0;

		if (changes.hp < 0) {
			effectType = 'damage';
			effectValue = changes.total;
		} else if (changes.hp > 0) {
			effectType = 'healing';
			effectValue = changes.total;
		} else if (changes.temp !== 0) {
			effectType = 'temp';
			effectValue = changes.temp;
		}

		if (!effectType || effectValue === 0) return;

		const canvasReference = (
			globalThis as {
				canvas?: {
					ready?: boolean;
					interface?: unknown;
				};
			}
		).canvas;
		const canvasInterface = canvasReference?.interface as
			| {
					createScrollingText?: (
						origin: { x: number; y: number },
						content: string,
						options?: {
							anchor?: number;
							jitter?: number;
							fontSize?: number;
							fill?: number;
							stroke?: number;
							strokeThickness?: number;
						},
					) => Promise<void>;
			  }
			| undefined;
		if (!canvasReference?.ready || !canvasInterface?.createScrollingText) return;

		const tokens = this.isToken ? [this.token] : this.getActiveTokens(true, true);
		if (tokens.length < 1) return;

		const fill = HP_SCROLLING_TEXT_COLORS[effectType];

		for (const tokenDocument of tokens) {
			if (!tokenDocument) continue;

			const isSecret = (tokenDocument as TokenDocument & { isSecret?: boolean }).isSecret === true;
			const tokenObject = tokenDocument.object as {
				visible?: boolean;
				center?: { x: number; y: number };
			} | null;
			if (!tokenObject?.visible || !tokenObject.center || isSecret) continue;

			const ringToken = tokenDocument as TokenDocument & {
				hasDynamicRing?: boolean;
				flashRing?: (ringType: string) => void;
			};

			// Ring flashes and scrolling text are purely cosmetic, and both canvas APIs
			// are frequently wrapped by third-party code. This runs inside `_onUpdate`,
			// so an error escaping here aborts the core update dispatch mid-flight and
			// takes the `updateActor` hook down with it — leaving sheets, token bars and
			// health-state syncs stale. Contain the failure to the token it happened on.
			try {
				if (ringToken.hasDynamicRing && ringToken.flashRing) {
					ringToken.flashRing(effectType);
				}

				const scrollingText = canvasInterface.createScrollingText(
					tokenObject.center,
					toSignedIntegerString(effectValue),
					{
						anchor: CONST.TEXT_ANCHOR_POINTS.TOP,
						jitter: 0.25,
						fill,
					},
				);

				void Promise.resolve(scrollingText).catch((error: unknown) => {
					console.warn('Nimble | Failed to display HP change feedback', error);
				});
			} catch (error) {
				console.warn('Nimble | Failed to display HP change feedback', error);
			}
		}
	}

	async applyDamage(damage: number): Promise<void> {
		const cardId = currentDamageCard();
		const damageAmount = Math.floor(Math.abs(Number(damage)));
		if (!Number.isFinite(damageAmount) || damageAmount <= 0) return;
		await this.#takeDamage(damageAmount, cardId, { useTemp: true });
	}

	/**
	 * The extra damage after the end of a Form does not use temp HP, because the Form's damage used
	 * them. Its damage taken is the whole damage.
	 */
	async #takeDamage(
		damageAmount: number,
		cardId: string | null,
		{ useTemp, taken = damageAmount }: { useTemp: boolean; taken?: number },
	): Promise<void> {
		const hp = this.#getCurrentHpSnapshot();
		const hit = damageOn(hp, damageAmount, useTemp);

		if (dropsToZero(hp.value, hit)) {
			const { value, max, temp } = hp;
			const { nextTemp } = hit;
			await this.#crossToZeroHp({
				value,
				max,
				temp,
				nextTemp,
				damageAmount,
				taken,
				cardId,
				useTemp,
			});
			return;
		}
		await this.#writeDamage(hp, hit, taken, cardId);
	}

	/** Writes damage that does not drop the creature to 0 HP. At 0 HP, a hero gets its Wounds. */
	async #writeDamage(
		hp: { value: number; temp: number },
		hit: ReturnType<typeof damageOn>,
		taken: number,
		cardId: string | null,
	): Promise<void> {
		const updates: Record<string, unknown> = {};
		if (hit.nextTemp !== hp.temp) updates['system.attributes.hp.temp'] = hit.nextTemp;
		if (hit.nextHp !== hp.value) updates['system.attributes.hp.value'] = hit.nextHp;
		if (Object.keys(updates).length > 0) {
			updates[`flags.${SYSTEM_ID}.damageTaken`] = taken;
			await this.#writeHp(updates, cardId);
		}
		if (hp.value === 0 && this.type === 'character') await this.#woundWhileDying(cardId);
	}

	/** Damage taken while Dying causes 2 Wounds, or 3 on a crit. */
	async #woundWhileDying(cardId: string | null): Promise<void> {
		const critical = damageCardIsCritical(cardId);
		await giveWounds(this, critical ? 3 : 2, {
			cause: 'dyingDamage',
			critical,
			source: woundSourceOfCard(cardId),
		});
	}

	async setCurrentHP(value: number): Promise<void> {
		const hpData = this.#getCurrentHpSnapshot();
		const requestedValue = Math.floor(Number(value));
		if (!Number.isFinite(requestedValue)) return;

		const nextValue = Math.clamp(requestedValue, 0, hpData.max);
		if (nextValue === hpData.value) return;

		if (nextValue === 0 && hpData.value > 0) {
			await this.#crossToZeroHp({
				value: hpData.value,
				max: hpData.max,
				temp: hpData.temp,
				nextTemp: hpData.temp,
				damageAmount: null,
				taken: null,
				cardId: null,
				useTemp: false,
			});
			return;
		}

		await this.update({ 'system.attributes.hp.value': nextValue } as Actor.UpdateData);
	}

	async #writeHp(updates: Record<string, unknown>, cardId: string | null): Promise<void> {
		if (Object.keys(updates).length < 1) return;
		if (cardId) await this.update(updates as Actor.UpdateData, damageCardOption(cardId) as never);
		else await this.update(updates as Actor.UpdateData);
	}

	/**
	 * HP would fall from above 0 to 0. A prevented drop writes nothing and grants no Wound. A Form that
	 * ends at 0 HP ends first, so the actor does not drop.
	 */
	async #crossToZeroHp(asked: ZeroHpDrop): Promise<void> {
		let input = asked;
		const form = currentActorTransform(this as unknown as ActorTransformHolder);
		if (form?.endsAtZero) {
			await this.#endActorTransformAtZeroHp(input, form.extraDamage);
			return;
		}

		const source = woundSourceOfCard(input.cardId);
		const drop = await resolveWouldDropToZero({
			actor: this,
			source,
			attack: damageCardIsAttack(input.cardId),
			damage: input.damageAmount,
		});
		if (drop.response === 'prevent') {
			if (drop.woundInstead > 0)
				await giveWounds(this, drop.woundInstead, { cause: 'direct', source });
			return;
		}

		// A question can be open for minutes. The damage lands on the HP of the answer.
		const now = this.#getCurrentHpSnapshot();
		const changed = now.value !== input.value || now.temp !== input.temp;
		if (drop.response === 'land' && input.damageAmount !== null && changed) {
			const hit = damageOn(now, input.damageAmount, input.useTemp);
			if (!dropsToZero(now.value, hit)) {
				await this.#writeDamage(now, hit, input.taken ?? input.damageAmount, input.cardId);
				return;
			}
			input = { ...input, value: now.value, temp: now.temp, nextTemp: hit.nextTemp };
		}

		const hp = drop.response === 'floor' ? (input.max >= 1 ? 1 : 0) : 0;
		const updates: Record<string, unknown> = {};
		if (input.nextTemp !== input.temp) updates['system.attributes.hp.temp'] = input.nextTemp;
		if (hp !== input.value) updates['system.attributes.hp.value'] = hp;
		if (input.taken !== null) updates[`flags.${SYSTEM_ID}.damageTaken`] = input.taken;
		await this.#writeHp(updates, input.cardId);

		if (drop.response === 'land') await giveWounds(this, 1, { cause: 'dropToZero', source });
		else if (drop.woundInstead > 0)
			await giveWounds(this, drop.woundInstead, { cause: 'direct', source });
	}

	/**
	 * The damage ends the Form and gives the actor its own HP back. With `extraDamage`, only the damage
	 * above the Form's HP then goes on to the actor, once, after the temp HP that it already used.
	 */
	async #endActorTransformAtZeroHp(input: ZeroHpDrop, extraDamage: boolean): Promise<void> {
		const updates: Record<string, unknown> = {};
		if (input.nextTemp !== input.temp) updates['system.attributes.hp.temp'] = input.nextTemp;
		if (input.taken !== null) updates[`flags.${SYSTEM_ID}.damageTaken`] = input.taken;
		await this.#writeHp(updates, input.cardId);
		await endActorTransformation(this as unknown as TransformedActor, {
			host: input.cardId ? { cardId: input.cardId } : undefined,
		});

		const usedTemp = input.temp - input.nextTemp;
		const extra = (input.damageAmount ?? 0) - usedTemp - input.value;
		if (extraDamage && extra > 0)
			await this.#takeDamage(extra, input.cardId, { useTemp: false, taken: input.taken ?? extra });
	}

	async setMaxHP(value: number): Promise<void> {
		const hpData = this.#getCurrentHpSnapshot();
		const requestedMax = Math.floor(Number(value));
		if (!Number.isFinite(requestedMax)) return;

		const nextMax = Math.max(0, requestedMax);
		const nextCurrent = Math.min(hpData.value, nextMax);

		const updates: Record<string, unknown> = {};
		if (nextMax !== hpData.max) updates['system.attributes.hp.max'] = nextMax;
		if (nextCurrent !== hpData.value) updates['system.attributes.hp.value'] = nextCurrent;

		if (Object.keys(updates).length < 1) return;
		await this.update(updates as Actor.UpdateData);
	}

	async setTempHP(value: number): Promise<void> {
		const hpData = this.#getCurrentHpSnapshot();
		const requestedTemp = Math.floor(Number(value));
		if (!Number.isFinite(requestedTemp)) return;

		const nextTemp = Math.max(0, requestedTemp);
		if (nextTemp === hpData.temp) return;

		await this.update({ 'system.attributes.hp.temp': nextTemp } as Actor.UpdateData);
	}

	/**
	 * Heal, set the HP (`setHp`, not above max HP), or give temp HP. Temp HP do not combine: a new
	 * amount that is not more is not given, and comes back as `refused` for the owner to choose.
	 * `quiet`: no toast, the caller asks.
	 */
	async applyHealing(
		healing: number,
		healingType?: string,
		{ quiet = false }: { quiet?: boolean } = {},
	): Promise<{ temp: number; amount: number } | null> {
		const { value, temp } = this.#getCurrentHpSnapshot();
		const healingAmount = Math.floor(Number(healing));
		if (!Number.isFinite(healingAmount)) return null;
		if (healingType === 'setHp') {
			await this.setCurrentHP(Math.max(0, healingAmount));
			return null;
		}
		if (healingAmount <= 0) return null;

		if (healingType === 'tempHealing') {
			if (healingAmount <= temp) {
				if (!quiet) {
					ui.notifications.warn(
						localize('NIMBLE.healingTypes.tempHealingNotGranted', {
							name: this.name,
							temp: String(temp),
							amount: String(healingAmount),
						}),
					);
				}
				return { temp, amount: healingAmount };
			}

			await this.setTempHP(healingAmount);
			return null;
		}

		await this.setCurrentHP(value + healingAmount);
		return null;
	}

	/** ------------------------------------------------------ */
	/**                  Data Functions                        */
	/** ------------------------------------------------------ */
	override getRollData(_item?: Item.Implementation): Record<string, unknown> {
		const data = { ...super.getRollData() } as Record<string, unknown>;
		const systemData = this.system as unknown as BaseActorSystemData;
		const savingThrows = systemData.savingThrows ?? {};

		// TODO: Add a shortcut for <saveType>Save
		Object.entries(savingThrows).reduce((acc, [key, save]) => {
			acc[`${key}Save`] = save.mod ?? 0;
			return acc;
		}, data);

		const monsterLevel = parseMonsterLevel(systemData.details?.level);
		if (monsterLevel !== undefined) data.level = monsterLevel;

		const damageTaken = Number(
			(this.flags as Record<string, { damageTaken?: unknown } | undefined>)?.[SYSTEM_ID]
				?.damageTaken,
		);
		data.damageTaken = Number.isFinite(damageTaken) ? damageTaken : 0;

		return data;
	}

	/**
	 * Returns the live `this.tags` Set used by predicate evaluation. Callers MUST
	 * treat it as read-only — mutating the returned Set mutates actor state and
	 * will corrupt subsequent predicate tests. Clone with `new Set(actor.getDomain())`
	 * if mutation is required.
	 */
	getDomain(): Set<string> {
		return this.tags;
	}

	/**
	 * Returns only `target:*` tags from this actor's domain. Used when evaluating
	 * a `targetCondition` predicate against this actor as a target — prevents
	 * `self:*` tags from leaking into the target evaluation namespace.
	 */
	getTargetDomain(): Set<string> {
		const targetTags = new Set<string>();
		for (const tag of this.tags) {
			if (tag.startsWith('target:')) targetTags.add(tag);
		}
		return targetTags;
	}

	async configureItem(id: string): Promise<void> {
		const item = this.items.get(id);

		if (!item) {
			console.error(
				`Attempted to display document sheet for item with id ${item}, but the item could not be found.`,
			);
			return;
		}

		item.sheet?.render(true);
	}

	async createItem(data: Item.CreateData) {
		this.createEmbeddedDocuments('Item', [data], { renderSheet: true });
	}

	async deleteItem(id: string): Promise<Item[]> {
		return this.deleteEmbeddedDocuments('Item', [id]);
	}

	async updateItem(id: string, data: Record<string, any>): Promise<NimbleBaseItem | undefined> {
		const item = this.items.get(id);

		if (!item) {
			console.error(`Attempted to update item with id ${item}, but the item could not be found.`);
			return undefined;
		}

		return item.update(data) as unknown as Promise<NimbleBaseItem | undefined>;
	}

	/** ------------------------------------------------------ */
	/**                  Roll Functions                        */
	/** ------------------------------------------------------ */
	/** Use an item of the actor: prepare the use, and finish it when it can go ahead. */
	async activateItem(id: string, options: Record<string, any> = {}): Promise<ChatMessage | null> {
		const use = await this.prepareItemUse(id, options);
		return use ? use.finish() : null;
	}

	/** Prepare a use of an item, as `prepareUse` of the item does. */
	async prepareItemUse(id: string, options: Record<string, any> = {}): Promise<PreparedUse | null> {
		const item = this.items.get(id) as NimbleBaseItem;

		if (!item) {
			console.error(`Attempted to activate item with id ${item}, but the item could not be found.`);
			return null;
		}
		return this.prepareUseOf(item, options);
	}

	/**
	 * Prepare a use of an item of the actor, or of a copy that it holds but does not have, such as a
	 * spell it casts once. Each use of a creature goes through here.
	 */
	async prepareUseOf(used: Item, options: Record<string, any> = {}): Promise<PreparedUse | null> {
		const item = used as NimbleBaseItem;
		const autoExecMacros =
			(this as Actor).getFlag(SYSTEM_ID, 'automaticallyExecuteAvailableMacros') ?? true;
		if (autoExecMacros) {
			options.executeMacro ??= item?.hasMacro;
		}

		if (!item.prepareUse) return null;
		return prepareChargedUse(
			this as Actor,
			withFreeNormalUse(this, item, options),
			async (next) => (await item.prepareUse?.(next)) ?? null,
		);
	}

	async rollAbilityCheckToChat(
		abilityKey: AbilityKeyType,
		options = {} as ActorRollOptions,
	): Promise<ChatMessage | null> {
		const { roll, rollData } = await this.rollAbilityCheck(abilityKey, options);
		const { rollMode, visibilityMode } = rollData ?? {};

		if (!roll) return null;

		const rerolls = await checkCardRerollData(
			this as unknown as RerollingActor,
			roll,
			{ kind: 'abilityCheck', key: abilityKey },
			rollMode ?? 0,
			options.dc,
		);
		const chatData = await this.prepareAbilityCheckChatCardData(abilityKey, rerolls, options.dc);

		ChatMessage.applyMode(chatData as Record<string, unknown>, toMessageMode(visibilityMode));
		return createCheckCard(chatData, rerolls);
	}

	async rollAbilityCheck(abilityKey: AbilityKeyType, options: ActorRollOptions = {}) {
		const systemData = this.system as unknown as BaseActorSystemData;
		const baseRollMode = calculateRollMode(
			this.isType('character') ? (systemData.abilities?.[abilityKey]?.defaultRollMode ?? 0) : 0,
			options.rollModeModifier,
			options.rollMode,
		);

		const rollData = await (options.skipRollDialog
			? this._checkWithNoWindow('abilityCheck', baseRollMode, (rollMode) =>
					this.getDefaultAbilityCheckData(abilityKey, rollMode, options),
				)
			: this.showCheckRollDialog('abilityCheck', {
					...options,
					abilityKey,
					rollMode: baseRollMode,
				}));

		if (!rollData) return { roll: null, rollData: null };

		const roll = new Roll(
			rollData.rollFormula,
			{
				...this.getRollData(),
				prompted: options.prompted ?? false,
				respondentId: this.uuid,
			} as Record<string, any>,
			conditionRollOptions(rollData.conditionRollModes),
		);

		await roll.evaluate();

		return { roll, rollData };
	}

	getDefaultAbilityCheckData(
		abilityKey: AbilityKeyType,
		rollMode: number,
		options = {} as ActorRollOptions,
	) {
		// `this` (a generic NimbleBaseActor<ActorType>) is not assignable to the
		// non-generic NimbleBaseActor param due to the polymorphic `_initializeSource`
		// contravariance introduced by v14 fvtt-types; the value is correct at runtime.
		const rollFormula = getRollFormula(this as unknown as NimbleBaseActor, {
			abilityKey,
			rollMode,
			situationalMods: options.situationalMods ?? '',
			type: 'abilityCheck',
		});

		return { rollFormula, rollMode, visibilityMode: options.visibilityMode };
	}

	async prepareAbilityCheckChatCardData(
		abilityKey: AbilityKeyType,
		rerolls: CheckCardRerollData<Roll<Record<string, unknown>>>,
		dc: number | null = null,
	) {
		return {
			author: game.user?.id,
			flavor: `${this.name}: ${CONFIG.NIMBLE.abilityScores[abilityKey]} Check`,
			type: 'abilityCheck',
			rolls: [rerolls.roll],
			system: {
				actorName: this?.name ?? game?.user?.name ?? '',
				actorType: this.type,
				permissions: this.permission,
				abilityKey,
				dc,
				...rerolls.system,
			},
		};
	}

	async rollSavingThrowToChat(
		saveKey: SaveKeyType,
		options = {} as ActorRollOptions,
	): Promise<ChatMessage | null> {
		const { roll, rollData } = await this.rollSavingThrow(saveKey, options);
		const { rollMode, visibilityMode } = rollData ?? {};

		if (!roll) return null;

		const rerolls = await checkCardRerollData(
			this as unknown as RerollingActor,
			roll,
			{ kind: 'save', key: saveKey },
			rollMode ?? 0,
			options.dc,
		);
		const chatData = await this.prepareSavingThrowChatCardData(saveKey, rerolls, options.dc);
		if (options.cardFlags) {
			foundry.utils.mergeObject(chatData as object, { flags: { [SYSTEM_ID]: options.cardFlags } });
		}

		ChatMessage.applyMode(chatData as Record<string, unknown>, toMessageMode(visibilityMode));
		return createCheckCard(chatData, rerolls);
	}

	async rollInitiativeToChat(options = {} as ActorRollOptions): Promise<ChatMessage | null> {
		const rollData = await this.resolveInitiativeRollData(options);
		if (!rollData) return null;

		const roll = Roll.create(
			rollData.rollFormula,
			this.getRollData(),
			conditionRollOptions(rollData.conditionRollModes),
		);
		await roll.evaluate();

		const chatData = (await roll.toMessage(
			{
				speaker: ChatMessage.getSpeaker({ actor: this as object as Actor }),
				flavor: game.i18n.format('COMBAT.RollsInitiative', { name: this.name }),
				flags: { core: { initiativeRoll: true } },
			},
			{ create: false },
		)) as ChatMessage.CreateData;
		ChatMessage.applyMode(
			chatData as Record<string, unknown>,
			toMessageMode(rollData.visibilityMode),
		);

		const combatant = game.combat?.getCombatantByActor(this.id ?? '') ?? null;
		Object.assign(
			chatData,
			await initiativeCardData({
				actor: this,
				actorName: this.name,
				roll,
				combatId: combatant ? (game.combat?.id ?? null) : null,
				combatantId: combatant?.id ?? null,
				foldedActionDelta: 0,
			}),
		);

		const message = (await ChatMessage.create(chatData)) ?? null;

		if (combatant) {
			// @ts-expect-error - nimble.initiativeRolled is a custom Nimble hook consumed by ruleEventDispatch
			Hooks.callAll(systemHookName('initiativeRolled'), {
				actor: this,
				combatant,
			});
		}

		return message;
	}

	async rollSavingThrow(saveKey: SaveKeyType, options: ActorRollOptions = {}) {
		const systemData = this.system as unknown as BaseActorSystemData;
		const baseRollMode = calculateRollMode(
			systemData.savingThrows?.[saveKey]?.defaultRollMode ?? 0,
			options.rollModeModifier,
			options.rollMode,
		);

		const rollData = options.skipRollDialog
			? this._checkWithNoWindow('savingThrow', baseRollMode, (rollMode) =>
					this.getDefaultSavingThrowData(saveKey, rollMode, options),
				)
			: await this.showCheckRollDialog('savingThrow', {
					...options,
					saveKey,
					rollMode: baseRollMode,
				});

		if (!rollData) return { roll: null, rollData: null };

		const roll = new NimbleRoll(
			rollData.rollFormula,
			{
				...this.getRollData(),
				prompted: options.prompted ?? false,
				respondentId: this?.token?.uuid ?? this.uuid,
			} as NimbleRoll.Data,
			conditionRollOptions(rollData.conditionRollModes),
		);

		await roll.evaluate();

		return { roll, rollData };
	}

	getDefaultSavingThrowData(
		saveKey: SaveKeyType,
		rollMode: number,
		options = {} as ActorRollOptions,
	) {
		// See note in getDefaultAbilityCheckData re: `this` cast.
		const rollFormula = getRollFormula(this as unknown as NimbleBaseActor, {
			saveKey,
			rollMode,
			situationalMods: options.situationalMods ?? '',
			type: 'savingThrow',
		});

		return { rollFormula, rollMode, visibilityMode: options.visibilityMode };
	}

	async resolveInitiativeRollData(
		options = {} as ActorRollOptions,
	): Promise<InitiativeRollData | null> {
		if (options.skipRollDialog) return this.initiativeWithNoWindow(options);
		return await this.showCheckRollDialog('initiative', {
			...options,
			rollMode: this.#initiativeRollMode(options),
		});
	}

	/** The initiative roll when no window opens. */
	initiativeWithNoWindow(options = {} as ActorRollOptions): InitiativeRollData {
		return this._checkWithNoWindow('initiative', this.#initiativeRollMode(options), (rollMode) =>
			this.getDefaultInitiativeData(rollMode, options),
		);
	}

	#initiativeRollMode(options: ActorRollOptions): number {
		const systemData = this.system as unknown as BaseActorSystemData & {
			attributes: { initiative: { defaultRollMode?: number } };
		};
		return calculateRollMode(
			systemData.attributes.initiative?.defaultRollMode ?? 0,
			options.rollModeModifier,
			options.rollMode,
		);
	}

	getDefaultInitiativeData(rollMode: number, options = {} as ActorRollOptions): InitiativeRollData {
		return {
			rollFormula: this._getInitiativeFormula({ ...options, rollMode }),
			rollMode,
			visibilityMode: options.visibilityMode,
		};
	}

	async prepareSavingThrowChatCardData(
		saveKey: SaveKeyType,
		rerolls: CheckCardRerollData<NimbleRoll | Roll<Record<string, unknown>>>,
		dc: number | null = null,
	) {
		return {
			author: game.user?.id,
			flavor: `${this.name}: ${CONFIG.NIMBLE.savingThrows[saveKey]} Save`,
			type: 'savingThrow',
			rolls: [rerolls.roll],
			system: {
				actorName: this?.name ?? game?.user?.name ?? '',
				actorType: this.type,
				permissions: this.permission,
				saveKey,
				dc,
				...rerolls.system,
			},
		};
	}

	/** The conditions that change a check. Only a character rolls for initiative. */
	checkConditionLines(type: RollDialogType): ConditionRollMode[] {
		if (type === 'initiative' && !this.isType('character')) return [];
		return conditionRollModes({ kind: 'check', roller: this });
	}

	/** A check with no roll window: the conditions that start on go on its roll mode. */
	_checkWithNoWindow<T extends { rollMode: number }>(
		type: RollDialogType,
		rollMode: number,
		build: (rollMode: number) => T,
	): T & { conditionRollModes: ConditionRollMode[] } {
		const applied = appliedConditionRollModes(this.checkConditionLines(type), rollMode);
		return { ...build(applied.rollMode), conditionRollModes: applied.lines };
	}

	async showCheckRollDialog(
		type: 'abilityCheck' | 'savingThrow' | 'skillCheck' | 'initiative',
		data: CheckRollDialogData,
	): Promise<any> {
		let title = '';

		switch (type) {
			case 'abilityCheck':
				title = `${this.name}: Configure ${
					CONFIG.NIMBLE.abilityScores[data?.abilityKey ?? '']
				} Ability Check`;
				break;
			case 'savingThrow':
				title = `${this.name}: Configure ${CONFIG.NIMBLE.savingThrows[data?.saveKey ?? '']} Save`;
				break;
			case 'skillCheck':
				title = `${this.name}: Configure ${CONFIG.NIMBLE.skills[data?.skillKey ?? '']} Skill Check`;
				break;
			case 'initiative':
				title = `${this.name}: Configure Initiative`;
				break;
			default:
				return null;
		}

		const { default: CheckRollDialog } = await import('../dialogs/CheckRollDialog.svelte.js');
		const dialog = new CheckRollDialog(this, title, { ...data, type });

		await dialog.render(true);
		const dialogData = await dialog.promise;

		return dialogData;
	}

	override async rollInitiative({
		createCombatants = false,
		rerollInitiative = false,
		initiativeOptions = {},
	}) {
		return super.rollInitiative({
			createCombatants,
			rerollInitiative,
			initiativeOptions,
		});
	}

	_getInitiativeFormula(rollOptions: Record<string, any>): string {
		if (!this.isType('character')) {
			return '0';
		}

		const systemData = this.system as unknown as BaseActorSystemData & {
			attributes: { initiative: { defaultRollMode?: number } };
		};

		// Get the default roll mode from character data (set by rules like initiativeRollMode)
		const defaultRollMode = systemData.attributes.initiative?.defaultRollMode ?? 0;

		// Calculate the effective roll mode: override > (default + modifier)
		const rollModeOverride = rollOptions?.rollMode ?? null;
		const rollModeModifier = rollOptions?.rollModeModifier ?? 0;
		const rollMode =
			rollModeOverride !== null ? rollModeOverride : defaultRollMode + rollModeModifier;

		// Build the d20 term based on roll mode (following constructD20Term pattern).
		// Uses Nimble's leftmost-on-tie keep modifiers (`khn`/`kln`).
		let d20Term = '1d20';
		if (rollMode > 0) {
			d20Term = `${rollMode + 1}d20khn`;
		} else if (rollMode < 0) {
			d20Term = `${Math.abs(rollMode) + 1}d20kln`;
		}

		const bonus = systemData.attributes.initiative?.mod || '';

		if (!bonus) return d20Term;

		return `${d20Term} + ${bonus}`;
	}

	/** ------------------------------------------------------ */
	/**                         CRUD                           */
	/** ------------------------------------------------------ */
	override async _preUpdate(
		changes: Actor.UpdateData,
		options: Actor.Database.PreUpdateOptions,
		user: User.Stored,
	) {
		const changesObj = changes as Record<string, unknown>;
		const hpWasChanged =
			foundry.utils.hasProperty(changesObj, 'system.attributes.hp.value') ||
			foundry.utils.hasProperty(changesObj, 'system.attributes.hp.temp');
		if (hpWasChanged) {
			// In-memory update-options passthrough (set here in _preUpdate, read in
			// _onUpdate on the same options object); never persisted as a flag, so
			// the literal key is self-consistent and intentional.
			const optionsWithTracking = options as Actor.Database.PreUpdateOptions & HpTrackingOptions;
			optionsWithTracking.nimble ??= {}; // allow-hardcoded-system-id
			optionsWithTracking.nimble.previousHp = this.#getCurrentHpSnapshot(); // allow-hardcoded-system-id
		}
		if (foundry.utils.hasProperty(changesObj, 'system.attributes.wounds.value')) {
			const optionsWithTracking = options as Actor.Database.PreUpdateOptions & HpTrackingOptions;
			optionsWithTracking.nimble ??= {}; // allow-hardcoded-system-id
			const woundsBefore = toFiniteInteger(
				foundry.utils.getProperty(this, 'system.attributes.wounds.value'),
			);
			optionsWithTracking.nimble.previousWounds = woundsBefore; // allow-hardcoded-system-id
		}

		// If hp drops below 0, set the value to 0.
		const hpValue = foundry.utils.getProperty(changesObj, 'system.attributes.hp.value');
		if (typeof hpValue === 'number' && hpValue < 0) {
			foundry.utils.setProperty(changesObj, 'system.attributes.hp.value', 0);
		}

		// If temp hp drops to or below 0, set the value to 0.
		const tempValue = foundry.utils.getProperty(changesObj, 'system.attributes.hp.temp');
		if (typeof tempValue === 'number' && tempValue < 0) {
			foundry.utils.setProperty(changesObj, 'system.attributes.hp.temp', 0);
		}

		// If Image is changed, change prototype token as well
		const img = foundry.utils.getProperty(changesObj, 'img');
		if (img) {
			// we don't update the token image if the tokenizer module is installed & active
			if (game.modules.get('tokenizer')?.active === false) {
				foundry.utils.setProperty(changes, 'prototypeToken.texture.src', img);
			}
		}

		const { prototypeToken } = changes as unknown as { prototypeToken?: AssignedToken };
		if (prototypeToken) {
			assignOwnTokenSize(prototypeToken, this.prototypeToken.toObject() as unknown as TokenSize);
		}

		return super._preUpdate(changes, options, user);
	}

	/**
	 * Concentration is the one condition an actor can hold more than one of, and
	 * core's toggle deletes every unlinked match in a single call. Turning it off
	 * while two tracks are held asks which to end instead of ending both.
	 *
	 * Mark Target markers show their status but core looks only for the
	 * status's own effect, so turning the status off takes the markers off too.
	 */
	override async toggleStatusEffect(
		statusId: string,
		options: Actor.ToggleStatusEffectOptions = {},
	): Promise<ActiveEffect.Implementation | boolean | undefined> {
		const markers = markerEffectIds(this as object as MarkedActor, statusId);
		if (markers.length > 0) {
			if (options.active === true) return true;
			await this.deleteEmbeddedDocuments('ActiveEffect', markers);
			await super.toggleStatusEffect(statusId, { ...options, active: false });
			return false;
		}

		if (statusId !== STATUS_EFFECT_IDS.concentration) {
			return super.toggleStatusEffect(statusId, options);
		}

		const held = heldConcentrations(this as object as ConcentratingActor);
		const removing = options.active === false || (options.active === undefined && held.length > 0);
		if (!removing || held.length < 2) return super.toggleStatusEffect(statusId, options);

		const ending = await promptForConcentrationToEnd(held);

		// Core's contract: true when the status is still active afterwards, false
		// when an effect was removed.
		if (ending.length === 0) return true;

		await this.deleteEmbeddedDocuments('ActiveEffect', ending);

		return held.length > ending.length;
	}

	override _onUpdate(
		_changed: Actor.UpdateData,
		options: Actor.Database.OnUpdateOperation,
		_userId: string,
	): void {
		super._onUpdate(_changed, options, _userId);

		const currentHp = this.#getCurrentHpSnapshot();
		const optionsWithTracking = options as Actor.Database.OnUpdateOperation & HpTrackingOptions;
		const previousHp = optionsWithTracking.nimble?.previousHp ?? this.#lastHpSnapshot; // allow-hardcoded-system-id

		this.#lastHpSnapshot = currentHp;
		if (!previousHp) return;

		const hpDelta = currentHp.value - previousHp.value;
		const tempDelta = currentHp.temp - previousHp.temp;
		if (hpDelta === 0 && tempDelta === 0) return;

		// Belt and braces: the emitter guards each token individually, but everything
		// around that loop (canvas lookups, token resolution) is patchable too, and
		// nothing cosmetic is worth aborting the core update dispatch for.
		try {
			this.#emitHpChangeScrollingText({
				hp: hpDelta,
				temp: tempDelta,
				total: hpDelta + tempDelta,
			});
		} catch (error) {
			console.warn('Nimble | Failed to emit HP change feedback', error);
		}
	}
}

export { NimbleBaseActor };
