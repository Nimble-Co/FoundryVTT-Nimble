import { SYSTEM_ID } from '#system';
import type { FormulaOwner } from '#types/formulaReferences.d.ts';
import type { NimbleRollData } from '#types/rollData.d.ts';
import { ChargePoolRuleConfig } from '#utils/chargePool/chargePoolRuleConfig.js';
import { getDicePoolDieFaces } from '#utils/dicePool/helpers.js';
import getDeterministicBonus from '../../dice/getDeterministicBonus.js';
import { Predicate, type RawPredicate } from '../../etc/Predicate.js';
import { isRuleAutomationEnabled } from '../../settings/automationSettings.js';
import { withoutRefills } from '../actorTransformation/withoutRefills.js';
import { checkFormulaReferences, poolOwner, ruleOwner } from '../rolls/formulaReferences.js';
import { grantedSpellLinkOf } from '../spell/grantedSpellLink.js';
import { isUnlimitedOutsideCombat } from './turnLimit.js';
import type {
	CharacterActorLike,
	ChargeConsumerRuleLike,
	ChargeConsumerState,
	ChargePoolDefinition,
	ChargePoolDieSize,
	ChargePoolInitialMode,
	ChargePoolMap,
	ChargePoolRuleLike,
	ChargePoolScope,
	ChargePoolState,
	ChargeRecoveryEntry,
	ChargeRecoveryGiven,
	ChargeRecoveryMode,
	ChargeRecoveryTrigger,
	ChargeShortfall,
	ModifyPoolRuleLike,
	NumericInput,
	PoolMaxBonusRuleLike,
	RecoveryUse,
	RuleBackedItem,
} from './types.js';

const VALID_RECOVERY_TRIGGERS: Set<ChargeRecoveryTrigger> = new Set(
	ChargePoolRuleConfig.recoveryTriggers,
);
const VALID_RECOVERY_MODES: Set<ChargeRecoveryMode> = new Set(ChargePoolRuleConfig.recoveryModes);
const VALID_DIE_SIZES: Set<ChargePoolDieSize> = new Set(ChargePoolRuleConfig.dieSizes);

function isCharacterActor(actor: Actor | null | undefined): actor is CharacterActorLike {
	return actor?.type === 'character';
}

function toFiniteNonNegativeInteger(value: NumericInput): number {
	const numericValue = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(numericValue)) return 0;
	return Math.max(0, Math.floor(numericValue));
}

function toNumericInput(value: unknown): NumericInput {
	if (typeof value === 'number' || typeof value === 'string') return value;
	if (value === null || value === undefined) return value;
	return undefined;
}

function clampCurrentToMax(current: number, max: number): number {
	return Math.max(0, Math.min(current, max));
}

function normalizeIdentifier(identifier: unknown): string {
	if (typeof identifier !== 'string') return '';
	return identifier.trim();
}

function normalizeIcon(icon: unknown): string | undefined {
	if (typeof icon !== 'string') return undefined;
	const trimmed = icon.trim();
	if (trimmed.length < 1) return undefined;
	return trimmed;
}

function buildChargePoolId(
	scope: ChargePoolScope,
	identifier: string,
	_poolSourceItemId: string,
): string {
	if (scope === 'actor') {
		return `actor:${identifier}`;
	}

	return identifier;
}

/** The id of one item's copy of an item pool that two items hold, such as two copies of one wand. */
type ItemPoolCopyId = `${string}@${string}`;

function itemPoolCopyId(identifier: string, itemId: string): ItemPoolCopyId {
	return `${identifier}@${itemId}`;
}

function isItemPoolCopyOf(poolId: string, identifier: string): boolean {
	return poolId.startsWith(itemPoolCopyId(identifier, ''));
}

/** The items that hold an item pool, by identifier: from the stored pools and the pool rules. */
function itemPoolHolders(actor: CharacterActorLike): Map<string, string[]> {
	const holders = new Map<string, string[]>();
	const add = (identifier: string, itemId: string) => {
		const ids = holders.get(identifier) ?? [];
		if (!ids.includes(itemId)) holders.set(identifier, [...ids, itemId]);
	};
	for (const item of actor.items.contents) {
		const itemId = normalizeIdentifier(item.id);
		if (itemId.length < 1) continue;
		const stored = foundry.utils.getProperty(item, ChargePoolRuleConfig.flagPath);
		if (isPlainRecord(stored)) {
			for (const identifier of Object.keys(stored)) add(normalizeIdentifier(identifier), itemId);
		}
		for (const rule of (item as RuleBackedItem).rules?.values() ?? []) {
			if (rule.type !== 'chargePool') continue;
			const poolRule = rule as ChargePoolRuleLike;
			if (toChargePoolScope(poolRule.scope) !== 'item') continue;
			add(normalizeIdentifier(poolRule.identifier || poolRule.id), itemId);
		}
	}
	return holders;
}

/**
 * The id of the item pool `identifier` that an item reads: the bare identifier, unless two items
 * hold a pool with it, such as two copies of one wand. Then each pool is `identifier@itemId`, and
 * an item reads its own pool, or the first one when it holds none.
 */
function itemPoolIdResolver(
	actor: CharacterActorLike,
): (identifier: string, itemId: string) => string {
	const holders = itemPoolHolders(actor);
	return (identifier, itemId) => {
		const ids = holders.get(identifier) ?? [];
		if (ids.length < 2) return identifier;
		return itemPoolCopyId(identifier, ids.includes(itemId) ? itemId : ids[0]);
	};
}

/** The pool id that a rule of the item reads, for either scope. */
function poolIdOf(
	actor: CharacterActorLike,
	scope: ChargePoolScope,
	identifier: string,
	itemId: string,
	resolve = itemPoolIdResolver(actor),
): string {
	return scope === 'actor'
		? buildChargePoolId('actor', identifier, itemId)
		: resolve(identifier, itemId);
}

function toChargePoolScope(value: unknown): ChargePoolScope {
	return value === 'actor' ? 'actor' : 'item';
}

/**
 * Only an explicit `true` sets one of a pool's display flags, so stored state
 * and rule data that predate a flag keep rendering where they always did.
 */
function toPoolDisplayFlag(value: unknown): boolean {
	return value === true;
}

function toChargePoolDieSize(value: unknown): ChargePoolDieSize | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim() as ChargePoolDieSize;
	if (VALID_DIE_SIZES.has(trimmed)) return trimmed;
	return null;
}

/**
 * Reads the stored seeding marker. Stays undefined when absent so a pool
 * written before the marker existed falls back to its maximum.
 */
function toSeededMarker(value: unknown): boolean | undefined {
	return typeof value === 'boolean' ? value : undefined;
}

/** The `temporary` field of a pool: present only when some of `current` is temporary. */
function temporaryOf(value: unknown, current: number): { temporary?: number } {
	const temporary = Math.min(
		toFiniteNonNegativeInteger(toNumericInput(value as NumericInput)),
		current,
	);
	return temporary > 0 ? { temporary } : {};
}

function getChargePoolMapFromActor(actor: CharacterActorLike): ChargePoolMap {
	const normalizedRecord: ChargePoolMap = {};

	const rawActorPools = foundry.utils.getProperty(actor, ChargePoolRuleConfig.flagPath);
	if (rawActorPools && typeof rawActorPools === 'object' && !Array.isArray(rawActorPools)) {
		const sourceRecord = rawActorPools as Record<string, unknown>;
		for (const [poolId, poolValue] of Object.entries(sourceRecord)) {
			if (!poolValue || typeof poolValue !== 'object' || Array.isArray(poolValue)) continue;
			if (!poolId.startsWith('actor:')) continue;

			const sourcePool = poolValue as Record<string, unknown>;
			const max = toFiniteNonNegativeInteger(toNumericInput(sourcePool.max));
			const current = clampCurrentToMax(
				toFiniteNonNegativeInteger(toNumericInput(sourcePool.current)),
				max,
			);

			const recoveries = normalizeRecoveries(sourcePool.recoveries);
			const identifier = normalizeIdentifier(sourcePool.identifier);
			const sourceItemId = normalizeIdentifier(sourcePool.sourceItemId);
			const sourceItemName = normalizeIdentifier(sourcePool.sourceItemName);
			const label = normalizeIdentifier(sourcePool.label);
			const dieSize = toChargePoolDieSize(sourcePool.dieSize);
			if (identifier.length < 1) continue;

			normalizedRecord[poolId] = {
				id: poolId,
				identifier,
				scope: 'actor',
				sourceItemId,
				sourceItemName,
				label: label || sourceItemName || identifier,
				current,
				max,
				...temporaryOf(sourcePool.temporary, current),
				dieSize,
				icon: normalizeIcon(sourcePool.icon),
				hidden: toPoolDisplayFlag(sourcePool.hidden),
				showAsResource: toPoolDisplayFlag(sourcePool.showAsResource),
				hideMax: toPoolDisplayFlag(sourcePool.hideMax),
				spentByFeaturesOnly: toPoolDisplayFlag(sourcePool.spentByFeaturesOnly),
				seeded: toSeededMarker(sourcePool.seeded),
				recoveries,
			};
		}
	}

	const resolve = itemPoolIdResolver(actor);
	for (const item of actor.items.contents) {
		const itemFlags = item.flags as Record<string, unknown>;
		const systemFlags = itemFlags[ChargePoolRuleConfig.flagScope];
		if (!systemFlags || typeof systemFlags !== 'object' || Array.isArray(systemFlags)) continue;
		const chargePoolsOnItem = (systemFlags as Record<string, unknown>)[
			ChargePoolRuleConfig.flagKey
		];
		if (
			!chargePoolsOnItem ||
			typeof chargePoolsOnItem !== 'object' ||
			Array.isArray(chargePoolsOnItem)
		) {
			continue;
		}

		const itemPoolRecord = chargePoolsOnItem as Record<string, unknown>;
		for (const [poolIdentifier, poolValue] of Object.entries(itemPoolRecord)) {
			if (!poolValue || typeof poolValue !== 'object' || Array.isArray(poolValue)) continue;

			const sourcePool = poolValue as Record<string, unknown>;
			const max = toFiniteNonNegativeInteger(toNumericInput(sourcePool.max));
			const current = clampCurrentToMax(
				toFiniteNonNegativeInteger(toNumericInput(sourcePool.current)),
				max,
			);
			const recoveries = normalizeRecoveries(sourcePool.recoveries);
			const normalizedIdentifier = normalizeIdentifier(poolIdentifier);
			const dieSize = toChargePoolDieSize(sourcePool.dieSize);
			if (normalizedIdentifier.length < 1) continue;

			const poolId = resolve(normalizedIdentifier, normalizeIdentifier(item.id));
			normalizedRecord[poolId] = {
				id: poolId,
				identifier: normalizedIdentifier,
				scope: 'item',
				sourceItemId: item.id ?? '',
				sourceItemName: item.name ?? '',
				label: item.name || normalizedIdentifier,
				current,
				max,
				...temporaryOf(sourcePool.temporary, current),
				dieSize,
				icon: normalizeIcon(sourcePool.icon),
				hidden: toPoolDisplayFlag(sourcePool.hidden),
				showAsResource: toPoolDisplayFlag(sourcePool.showAsResource),
				hideMax: toPoolDisplayFlag(sourcePool.hideMax),
				spentByFeaturesOnly: toPoolDisplayFlag(sourcePool.spentByFeaturesOnly),
				seeded: toSeededMarker(sourcePool.seeded),
				recoveries,
			};
		}
	}

	return normalizedRecord;
}

/**
 * Sums every `poolMaxBonus` rule the actor owns for a pool identifier (e.g. each
 * "+1 Max Combat Die" item a Commander holds contributes +1 to "combat-dice").
 * Returns 0 when the actor owns no matching rule.
 */
function getPoolMaxBonusTotal(actor: CharacterActorLike, identifier: string): number {
	const rules = (actor as { rules?: PoolMaxBonusRuleLike[] }).rules ?? [];

	let total = 0;
	for (const rule of rules) {
		if (rule?.type !== 'poolMaxBonus') continue;
		if (!rule.appliesToPool?.(identifier)) continue;
		total += rule.amount;
	}
	return total;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Roll data of one pool: its die size, if it has a die, and its stored charges. */
type PoolRollData = { faces?: number; current?: number };

function addPoolRollData(
	target: Record<string, PoolRollData>,
	identifier: unknown,
	dieSize: unknown,
	current?: unknown,
): void {
	const key = normalizeIdentifier(identifier);
	if (key.length < 1) return;
	const size = toChargePoolDieSize(dieSize);
	const entry: PoolRollData = {};
	if (size !== null) entry.faces = Number(size.slice(1));
	if (current !== undefined) entry.current = toFiniteNonNegativeInteger(current as NumericInput);
	if (Object.keys(entry).length > 0) target[key] = entry;
}

/**
 * Roll data for `@pools.<identifier>.faces` and `@pools.<identifier>.current`. Reads the stored
 * pool state, and the die size of a pool rule nothing stored yet, then the dice pools; a charge
 * pool wins over a dice pool of the same identifier. It resolves no formula, because pool max
 * formulas resolve against roll data and must not recurse.
 */
function getChargePoolRollData(actor: CharacterActorLike): Record<string, PoolRollData> {
	const pools: Record<string, PoolRollData> = {};
	const currentOf = (pool: Record<string, unknown>) =>
		isUnlimitedOutsideCombat(actor, pool.recoveries) ? pool.max : pool.current;

	const actorPools = foundry.utils.getProperty(actor, ChargePoolRuleConfig.flagPath);
	if (isPlainRecord(actorPools)) {
		for (const [poolId, pool] of Object.entries(actorPools)) {
			if (!poolId.startsWith('actor:') || !isPlainRecord(pool)) continue;
			addPoolRollData(pools, pool.identifier, pool.dieSize, currentOf(pool));
		}
	}

	for (const item of actor.items.contents) {
		const itemPools = foundry.utils.getProperty(item, ChargePoolRuleConfig.flagPath);
		if (!isPlainRecord(itemPools)) continue;
		for (const [identifier, pool] of Object.entries(itemPools)) {
			if (isPlainRecord(pool)) addPoolRollData(pools, identifier, pool.dieSize, currentOf(pool));
		}
	}

	addUnstoredPoolDieFaces(actor, pools);
	const dicePools = getDicePoolDieFaces(actor as Parameters<typeof getDicePoolDieFaces>[0]);
	return { ...dicePools, ...pools };
}

function addUnstoredPoolDieFaces(
	actor: CharacterActorLike,
	pools: Record<string, PoolRollData>,
): void {
	const modifiers = getChargePoolModifiers(actor);
	for (const item of actor.items.contents) {
		for (const rule of (item as RuleBackedItem).rules?.values() ?? []) {
			if (rule.type !== 'chargePool' || rule.disabled) continue;
			const poolRule = rule as ChargePoolRuleLike;
			const identifier = normalizeIdentifier(poolRule.identifier || poolRule.id);
			if (identifier.length < 1 || identifier in pools) continue;
			const resized = (modifiers.get(identifier) ?? []).findLast((modifier) =>
				Boolean(modifier.dieSize?.trim()),
			);
			addPoolRollData(pools, identifier, resized?.dieSize ?? poolRule.dieSize);
		}
	}
}

function resolveFormulaToInteger(
	actor: CharacterActorLike,
	formula: unknown,
	owner?: FormulaOwner,
): number {
	if (typeof formula !== 'string' || formula.trim().length < 1) return 0;
	const rollData = actor.getRollData();
	if (owner) checkFormulaReferences(formula, actor, owner, { rollData });
	const resolvedValue = getDeterministicBonus(formula, rollData as NimbleRollData);
	return toFiniteNonNegativeInteger(resolvedValue);
}

function resolveSignedFormulaToInteger(
	actor: CharacterActorLike,
	formula: unknown,
	owner?: FormulaOwner,
): number {
	if (typeof formula !== 'string' || formula.trim().length < 1) return 0;
	const rollData = actor.getRollData();
	if (owner) checkFormulaReferences(formula, actor, owner, { rollData });
	const resolvedValue = getDeterministicBonus(formula, rollData as NimbleRollData);
	const numeric = typeof resolvedValue === 'number' ? resolvedValue : Number(resolvedValue);
	if (!Number.isFinite(numeric)) return 0;
	return Math.trunc(numeric);
}

function getChargePoolModifiers(actor: CharacterActorLike): Map<string, ModifyPoolRuleLike[]> {
	const modifiersByIdentifier = new Map<string, ModifyPoolRuleLike[]>();
	for (const item of actor.items.contents) {
		const ruleBackedItem = item as RuleBackedItem;
		const rules = ruleBackedItem.rules;
		if (!rules) continue;

		for (const rule of rules.values()) {
			if (rule.type !== 'modifyPool' || rule.disabled) continue;
			const modifier = rule as ModifyPoolRuleLike;
			if (modifier.poolType !== 'charge') continue;
			// Respect the rule's predicate (e.g. level: { min: 5 } gating).
			const ruleWithApplies = rule as { appliesTo?: () => boolean };
			if (typeof ruleWithApplies.appliesTo === 'function' && !ruleWithApplies.appliesTo()) continue;
			const poolIdentifier = normalizeIdentifier(modifier.poolIdentifier);
			if (poolIdentifier.length < 1) continue;

			const existing = modifiersByIdentifier.get(poolIdentifier) ?? [];
			existing.push(ruleBackedItem.unusable ? withoutRefills(modifier) : modifier);
			modifiersByIdentifier.set(poolIdentifier, existing);
		}
	}

	// Stable sort by rule priority so later-priority modifiers override earlier ones.
	for (const list of modifiersByIdentifier.values()) {
		list.sort(
			(a, b) =>
				((a as { priority?: number }).priority ?? 0) - ((b as { priority?: number }).priority ?? 0),
		);
	}

	return modifiersByIdentifier;
}

function applyModifiersToDefinition(
	actor: CharacterActorLike,
	definition: ChargePoolDefinition,
	modifiers: ModifyPoolRuleLike[] | undefined,
): ChargePoolDefinition {
	if (!modifiers || modifiers.length < 1) return definition;

	let dieSize = definition.dieSize;
	let max = definition.max;
	let recoveries = definition.recoveries;

	for (const modifier of modifiers) {
		if (typeof modifier.dieSize === 'string' && modifier.dieSize.trim().length > 0) {
			const next = toChargePoolDieSize(modifier.dieSize);
			if (next !== null) dieSize = next;
		}
		if (typeof modifier.maxDelta === 'string' && modifier.maxDelta.trim().length > 0) {
			max = Math.max(
				0,
				max + resolveSignedFormulaToInteger(actor, modifier.maxDelta, ruleOwner(modifier)),
			);
		}
		// Contributed recovery entries append after the pool's own, so a feature
		// can give an existing pool a new way to come back without the pool's own
		// rule knowing about it. The modifier's rule-level predicate already gated
		// inclusion, so entries land unconditionally once it applies.
		const source = modifier.parentDocument?.name;
		const contributed = normalizeRecoveries(modifier.addRefills).map((entry) =>
			source ? { ...entry, source } : entry,
		);
		if (contributed.length > 0) {
			recoveries = [...recoveries, ...contributed];
		}
	}

	return { ...definition, dieSize, max, recoveries };
}

function normalizeRecoveries(value: unknown): ChargeRecoveryEntry[] {
	if (!Array.isArray(value)) return [];

	const recoveries: ChargeRecoveryEntry[] = [];
	for (const entry of value) {
		if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
		const sourceEntry = entry as Record<string, unknown>;
		const trigger = sourceEntry.trigger;
		if (
			typeof trigger !== 'string' ||
			!VALID_RECOVERY_TRIGGERS.has(trigger as ChargeRecoveryTrigger)
		) {
			continue;
		}

		// Drop rather than coerce. A modifier's mode vocabulary is the dice one,
		// which is wider, so an entry can name a mode charge pools do not have.
		// Falling back to a default would make it do something the author never
		// asked for; dropping matches how an unknown trigger is treated.
		const modeValue = sourceEntry.mode;
		if (!VALID_RECOVERY_MODES.has(modeValue as ChargeRecoveryMode)) continue;
		const formula = typeof sourceEntry.value === 'string' ? sourceEntry.value : '1';

		const normalized: ChargeRecoveryEntry = {
			trigger: trigger as ChargeRecoveryTrigger,
			mode: modeValue as ChargeRecoveryMode,
			value: formula,
		};
		if (sourceEntry.temporary === true) normalized.temporary = true;
		if (sourceEntry.notWhenSpent === true) normalized.notWhenSpent = true;
		if (sourceEntry.needsFeatureEffects === true) normalized.needsFeatureEffects = true;

		// Initialized rule data carries Predicate instances (whose enumerable
		// shape is { isValid, _source }); persisted flag state may carry that
		// serialized shape. Unwrap to the raw predicate object in both cases.
		let predicate = sourceEntry.predicate;
		if (predicate && typeof predicate === 'object' && '_source' in predicate) {
			predicate = (predicate as { _source?: unknown })._source;
		}
		if (
			predicate &&
			typeof predicate === 'object' &&
			!Array.isArray(predicate) &&
			Object.keys(predicate).length > 0
		) {
			normalized.predicate = predicate as Record<string, unknown>;
		}

		recoveries.push(normalized);
	}

	return recoveries;
}

function getChargePoolDefinitions(actor: CharacterActorLike): ChargePoolDefinition[] {
	const definitions: ChargePoolDefinition[] = [];
	const modifiersByIdentifier = getChargePoolModifiers(actor);
	const resolve = itemPoolIdResolver(actor);

	for (const item of actor.items.contents) {
		const ruleBackedItem = item as RuleBackedItem;
		const rules = ruleBackedItem.rules;
		if (!rules) continue;
		const sourceItemId = normalizeIdentifier(item.id);
		if (sourceItemId.length < 1) continue;

		for (const rule of rules.values()) {
			if (rule.type !== 'chargePool' || rule.disabled) continue;
			const poolRule = rule as ChargePoolRuleLike;
			// A pool whose condition does not hold does not exist yet, so it is not
			// tracked and not shown. This is what keeps a pool that only a later
			// feature uses from sitting on the sheet doing nothing until then.
			if (poolRule.appliesTo?.() === false) continue;
			const identifier = normalizeIdentifier(poolRule.identifier || poolRule.id);
			if (identifier.length < 1) continue;

			const scope = toChargePoolScope(poolRule.scope);
			// The pool max is the resolved formula PLUS every poolMaxBonus rule the actor owns
			// for this pool (e.g. each "+1 Max Combat Die" item). Applying the bonus here —
			// rather than requiring the formula to reference @<pool>Bonus — keeps it correct even
			// when an actor carries a stale embedded formula.
			const max =
				resolveFormulaToInteger(actor, poolRule.max, ruleOwner(poolRule)) +
				getPoolMaxBonusTotal(actor, identifier);
			const id = poolIdOf(actor, scope, identifier, sourceItemId, resolve);
			const initial: ChargePoolInitialMode = poolRule.initial === 'zero' ? 'zero' : 'max';
			const recoveries = normalizeRecoveries(poolRule.recoveries);
			const dieSize = toChargePoolDieSize(poolRule.dieSize);

			const baseDefinition: ChargePoolDefinition = {
				id,
				identifier,
				scope,
				sourceItemId,
				sourceItemName: item.name,
				label: normalizeIdentifier(poolRule.label) || item.name || identifier,
				max,
				dieSize,
				icon: normalizeIcon(poolRule.icon),
				hidden: toPoolDisplayFlag(poolRule.hidden),
				showAsResource: toPoolDisplayFlag(poolRule.showAsResource),
				hideMax: toPoolDisplayFlag(poolRule.hideMax),
				spentByFeaturesOnly: toPoolDisplayFlag(poolRule.spentByFeaturesOnly),
				initial,
				recoveries,
			};

			definitions.push(
				applyModifiersToDefinition(actor, baseDefinition, modifiersByIdentifier.get(identifier)),
			);
		}
	}

	return definitions;
}

function buildEffectiveChargePoolMap(actor: CharacterActorLike): ChargePoolMap {
	const existingPools = getChargePoolMapFromActor(actor);
	const definitions = getChargePoolDefinitions(actor);
	const unusableIds = new Set(
		actor.items.contents.filter((item) => (item as RuleBackedItem).unusable).map((item) => item.id),
	);
	const unusable = (itemId: string) => unusableIds.has(itemId);
	const nextPools: ChargePoolMap = {};

	for (const definition of definitions) {
		const existingPool = existingPools[definition.id];
		if (unusable(definition.sourceItemId)) {
			// An item pool stores no label, so the rule gives it.
			if (existingPool) nextPools[definition.id] = { ...existingPool, label: definition.label };
			continue;
		}
		const defaultCurrent = definition.initial === 'zero' ? 0 : definition.max;
		// A pool takes its initial value until it has been seeded. The marker is
		// stored rather than derived from the maximum, so a maximum that falls to
		// zero and returns does not re-seed a pool the player has already spent.
		// Pools stored before the marker existed are read as seeded when they held
		// a maximum.
		const wasSeeded = existingPool !== undefined && (existingPool.seeded ?? existingPool.max > 0);
		const current = isUnlimitedOutsideCombat(actor, definition.recoveries)
			? definition.max
			: clampCurrentToMax(wasSeeded ? existingPool.current : defaultCurrent, definition.max);

		nextPools[definition.id] = {
			id: definition.id,
			identifier: definition.identifier,
			scope: definition.scope,
			sourceItemId: definition.sourceItemId,
			sourceItemName: definition.sourceItemName,
			label: definition.label,
			current,
			max: definition.max,
			...temporaryOf(wasSeeded ? existingPool.temporary : 0, current),
			seeded: wasSeeded || definition.max > 0,
			dieSize: definition.dieSize,
			icon: existingPool?.icon ?? definition.icon,
			// The rule is the source of truth for visibility: flipping the flag on the
			// rule re-hides or re-reveals a pool that is already tracked in storage.
			hidden: definition.hidden,
			showAsResource: definition.showAsResource,
			hideMax: definition.hideMax,
			spentByFeaturesOnly: definition.spentByFeaturesOnly,
			recoveries: definition.recoveries,
		};
	}

	// The pool of an Unusable item stays as it is, and its stored recoveries still apply on a rest.
	for (const [id, pool] of Object.entries(existingPools)) {
		if (!(id in nextPools) && unusable(pool.sourceItemId)) nextPools[id] = pool;
	}

	return nextPools;
}

/** The item whose grant gave this Granted Spell, on the same actor. Its "spent on a cast" consumers apply. */
function grantSourceOf(actor: CharacterActorLike, item: RuleBackedItem): RuleBackedItem | null {
	if (item.type !== 'spell') return null;
	const link = grantedSpellLinkOf(item as never);
	if (!link) return null;
	return (actor.items.get(link.item) as RuleBackedItem | undefined) ?? null;
}

/**
 * The identifiers of the item pools that an item not on the actor declares, and that no item on the
 * actor holds. There is no pool to spend from, so its consumers of these pools ask for nothing.
 */
function unheldPoolIdentifiers(actor: CharacterActorLike, item: RuleBackedItem): Set<string> {
	if (actor.items.contents.some((held) => held.id === item.id)) return new Set();
	const holders = itemPoolHolders(actor);
	return new Set(
		[...(item.rules?.values() ?? [])]
			.filter((rule) => rule.type === 'chargePool' && toChargePoolScope(rule.scope) === 'item')
			.map((rule) => normalizeIdentifier(rule.identifier || rule.id))
			.filter((identifier) => !holders.has(identifier)),
	);
}

/**
 * The charge consumers declared on an item.
 *
 * Variable consumers are left out by default: their spend is chosen by the
 * player at activation and deducted from that choice, so a caller that spends
 * or validates a fixed cost must not see them. Callers that describe an item's
 * relationship to a pool (the sheet readout, the activation dialog) pass
 * `includeVariable`.
 */
function getChargeConsumers(
	actor: CharacterActorLike,
	item: RuleBackedItem,
	{
		includeVariable = false,
		freeUse = false,
		confirmedShortfalls,
	}: {
		includeVariable?: boolean;
		freeUse?: boolean;
		confirmedShortfalls?: readonly ChargeShortfall[];
	} = {},
): ChargeConsumerState[] {
	const sourceItemId = normalizeIdentifier(item.id);
	if (sourceItemId.length < 1) return [];
	const own = [...(item.rules?.values() ?? [])].filter(
		(rule) => (rule as ChargeConsumerRuleLike).spentOn !== 'grantedSpells',
	);
	const source = grantSourceOf(actor, item);
	const fromGrant = [...(source?.rules?.values() ?? [])].filter(
		(rule) => (rule as ChargeConsumerRuleLike).spentOn === 'grantedSpells',
	);
	const ownerOf = new Map<unknown, string>([
		...own.map((rule) => [rule, sourceItemId] as const),
		...fromGrant.map((rule) => [rule, normalizeIdentifier(source?.id)] as const),
	]);
	const resolve = itemPoolIdResolver(actor);
	const unheldPools = unheldPoolIdentifiers(actor, item);
	let stored: ChargePoolMap | undefined;
	const recoveriesOf = (poolId: string) => {
		stored ??= getChargePoolMapFromActor(actor);
		return (
			stored[poolId]?.recoveries ??
			getChargePoolDefinitions(actor).find((definition) => definition.id === poolId)?.recoveries
		);
	};

	const consumers: ChargeConsumerState[] = [];
	for (const rule of [...own, ...fromGrant]) {
		if (rule.type !== 'chargeConsumer' || rule.disabled) continue;
		const consumerRule = rule as ChargeConsumerRuleLike;
		// Respect the rule's predicate. A consumer that does not apply is skipped
		// entirely, so it neither validates nor spends: that is what lets an
		// activation keep working once its optional charge-gated rider is spent,
		// instead of the empty pool blocking the whole use.
		if (consumerRule.appliesTo?.() === false) continue;
		if (consumerRule.cardOffer) continue;
		const poolIdentifier = normalizeIdentifier(
			consumerRule.poolIdentifier || consumerRule.identifier || consumerRule.id,
		);
		if (poolIdentifier.length < 1) continue;

		const variable = consumerRule.costMode === 'variable';
		if (variable && !includeVariable) continue;
		const allowFree = !variable && consumerRule.allowFree === true;
		if (freeUse && allowFree) continue;

		const poolScope = toChargePoolScope(consumerRule.poolScope);
		if (poolScope === 'item' && unheldPools.has(poolIdentifier)) continue;
		const maxCostFormula = typeof consumerRule.maxCost === 'string' ? consumerRule.maxCost : '';
		const poolId = poolIdOf(
			actor,
			poolScope,
			poolIdentifier,
			ownerOf.get(rule) ?? sourceItemId,
			resolve,
		);
		const cost =
			!variable && isUnlimitedOutsideCombat(actor, recoveriesOf(poolId))
				? 0
				: resolveFormulaToInteger(actor, consumerRule.cost, ruleOwner(consumerRule));
		consumers.push({
			poolId,
			poolIdentifier,
			cost,
			variable,
			maxCost:
				variable && maxCostFormula.trim().length > 0
					? resolveFormulaToInteger(actor, maxCostFormula, ruleOwner(consumerRule))
					: null,
			...(allowFree ? { allowFree } : {}),
			...(consumerRule.oncePerTurn === true ? { oncePerTurn: true as const } : {}),
		});
	}

	// The player approved only these deficits. Still pay every available charge, and
	// let normal validation refuse a larger shortfall if costs changed during the roll.
	if (confirmedShortfalls?.length) {
		const pools = buildEffectiveChargePoolMap(actor);
		for (const { poolId, required, available } of confirmedShortfalls) {
			const pool = pools[poolId];
			if (!pool || pool.current < available) continue;
			const fixed = consumers.filter((entry) => !entry.variable && entry.poolId === poolId);
			if (fixed.reduce((sum, entry) => sum + entry.cost, 0) !== required) continue;
			let remaining = pool.current;
			for (const entry of fixed) {
				entry.cost = Math.min(remaining, entry.cost);
				remaining -= entry.cost;
			}
		}
	}
	return consumers;
}

/** Whether the roll window of this item offers a use with no charge. */
function itemOffersFreeUse(actor: CharacterActorLike, item: RuleBackedItem): boolean {
	return getChargeConsumers(actor, item).some((consumer) => consumer.allowFree);
}

/**
 * Total fixed charge cost this item takes from each pool, keyed by pool id.
 *
 * A variable spend has to stay inside what is left once these are reserved.
 * The roll window sizes it before the fixed cost is paid, so an amount sized
 * against the raw balance would leave the pool short of the fixed cost.
 */
function getFixedChargeCostsByPool(
	actor: CharacterActorLike,
	item: RuleBackedItem,
): Map<string, number> {
	const costsByPoolId = new Map<string, number>();
	for (const consumer of getChargeConsumers(actor, item)) {
		costsByPoolId.set(consumer.poolId, (costsByPoolId.get(consumer.poolId) ?? 0) + consumer.cost);
	}
	return costsByPoolId;
}

/**
 * Pools that more than one variable consumer on this item spends from.
 *
 * The activation collects one amount per pool, so a second variable consumer
 * on the same pool has no amount of its own: what the author asked for cannot
 * be honoured, and guessing between "one budget" and "two spends" would make
 * the item quietly do something nobody wrote. The use is refused instead.
 */
function findConflictingVariablePools(
	actor: CharacterActorLike,
	item: RuleBackedItem,
): ChargeConsumerState[] {
	const seen = new Map<string, ChargeConsumerState>();
	const conflicting = new Map<string, ChargeConsumerState>();

	for (const consumer of getChargeConsumers(actor, item, { includeVariable: true })) {
		if (!consumer.variable) continue;
		const first = seen.get(consumer.poolId);
		if (first) conflicting.set(consumer.poolId, first);
		else seen.set(consumer.poolId, consumer);
	}

	return [...conflicting.values()];
}

/**
 * Variable consumers on this item whose amount could never be asked for.
 *
 * A hidden pool is an internal gate rather than a resource the player manages,
 * so it renders no stepper to prompt with; a maximum below the minimum leaves
 * no legal amount; and a spell is routed to the upcast window, which asks about
 * tier rather than charges. Each would post a card that resolved `@spent` as 0
 * and moved neither the pool nor the target, so the use is refused instead.
 */
function findUnofferableVariableSpends(
	actor: CharacterActorLike,
	item: RuleBackedItem,
): Array<{ poolIdentifier: string; poolLabel: string; minimum: number; available: number }> {
	const pools = buildEffectiveChargePoolMap(actor);
	const unofferable: Array<{
		poolIdentifier: string;
		poolLabel: string;
		minimum: number;
		available: number;
	}> = [];

	for (const consumer of getChargeConsumers(actor, item, { includeVariable: true })) {
		if (!consumer.variable) continue;
		const pool = pools[consumer.poolId];
		if (!pool) continue;

		const minimum = Math.max(1, consumer.cost);
		const offerable =
			!pool.hidden &&
			item.type !== 'spell' &&
			(consumer.maxCost === null || consumer.maxCost >= minimum);
		if (offerable) continue;

		unofferable.push({
			poolIdentifier: consumer.poolIdentifier,
			poolLabel: pool.label,
			minimum,
			available: toFiniteNonNegativeInteger(pool.current),
		});
	}

	return unofferable;
}

function getApplicableUsageTriggers(context: {
	isMiss?: boolean;
	isCritical?: boolean;
	noRecovery?: boolean;
}): ChargeRecoveryTrigger[] {
	if (context.isMiss === true || context.noRecovery === true) return [];

	const triggers: ChargeRecoveryTrigger[] = ['onHit'];
	if (context.isCritical === true) {
		triggers.push('onCriticalHit', 'onCritOrKill');
	}

	return triggers;
}

/**
 * Test a recovery entry's optional predicate against the actor's live domain.
 * Entries without a predicate (or with an empty one) always apply. Mirrors the
 * dice pool refill path, so the same modifier behaves the same on either pool.
 */
function recoveryPredicateHolds(
	actor: CharacterActorLike,
	recovery: ChargeRecoveryEntry,
	use?: RecoveryUse,
): boolean {
	const raw = recovery.predicate;
	if (!raw || Object.keys(raw).length < 1) return true;

	const actorWithDomain = actor as unknown as { getDomain?: () => Set<string> };
	const domain = new Set(actorWithDomain.getDomain?.() ?? []);
	for (const tag of use?.domain ?? []) domain.add(tag);
	return new Predicate(raw as RawPredicate).test(domain);
}

function recoveredValue(
	actor: CharacterActorLike,
	pool: ChargePoolState,
	recovery: ChargeRecoveryEntry,
): number {
	if (recovery.mode === 'refresh') return pool.max;

	const value = resolveFormulaToInteger(actor, recovery.value, poolOwner(actor, pool));
	if (recovery.mode === 'set') return clampCurrentToMax(value, pool.max);
	return clampCurrentToMax(pool.current + value, pool.max);
}

function addRecoveryGiven(
	given: ChargeRecoveryGiven,
	poolId: string,
	trigger: ChargeRecoveryTrigger,
	change: number,
): void {
	if (change === 0) return;
	const entry = given.find((e) => e.poolId === poolId && e.trigger === trigger);
	if (entry) entry.change += change;
	else given.push({ poolId, trigger, change });
}

/**
 * Apply every recovery whose trigger is in `triggers`. When `given` is passed,
 * the net change each trigger made on each pool is added to it.
 */
function applyRecoveryTriggersToPools(
	actor: CharacterActorLike,
	pools: ChargePoolMap,
	triggers: ChargeRecoveryTrigger[],
	given?: ChargeRecoveryGiven,
	use?: RecoveryUse,
): ChargePoolMap {
	if (triggers.length < 1) return pools;

	const triggerSet = new Set(triggers);
	const nextPools = foundry.utils.deepClone(pools) as ChargePoolMap;

	for (const [poolId, pool] of Object.entries(nextPools)) {
		for (const recovery of pool.recoveries) {
			if (!triggerSet.has(recovery.trigger)) continue;
			if (recovery.notWhenSpent && use?.spentPoolIds?.has(poolId)) continue;
			if (recovery.needsFeatureEffects && !isRuleAutomationEnabled()) continue;
			// Entry-level predicates are evaluated now, against live state, so a
			// recovery can depend on something that flips mid-combat.
			if (!recoveryPredicateHolds(actor, recovery, use)) continue;

			const before = pool.current;
			pool.current = recoveredValue(actor, pool, recovery);
			const gained = pool.current - before;
			if (recovery.temporary && gained > 0) pool.temporary = (pool.temporary ?? 0) + gained;

			if (given) addRecoveryGiven(given, poolId, recovery.trigger, pool.current - before);
		}
	}

	return nextPools;
}

function resolveRecoveryTrigger(
	pool: ChargePoolState | undefined,
	triggers: ChargeRecoveryTrigger[],
): ChargeRecoveryTrigger {
	if (!pool || triggers.length < 1) return 'onHit';

	for (let index = triggers.length - 1; index >= 0; index -= 1) {
		const trigger = triggers[index];
		if (pool.recoveries.some((recovery) => recovery.trigger === trigger)) {
			return trigger;
		}
	}

	return triggers[triggers.length - 1] ?? 'onHit';
}

/**
 * The pool as it is written: uses spent since the stored state come out of
 * its temporary uses first. A stored count that falls to none is written as 0,
 * because a flag update merges and would keep the old count.
 */
function withTemporarySpentFirst(poolState: ChargePoolState, stored: unknown): ChargePoolState {
	const storedPool = (stored ?? {}) as { current?: unknown; temporary?: unknown };
	const storedCurrent = toFiniteNonNegativeInteger(
		toNumericInput(storedPool.current as NumericInput),
	);
	const spent = Math.max(0, storedCurrent - poolState.current);
	const temporary = Math.min(Math.max(0, (poolState.temporary ?? 0) - spent), poolState.current);
	const { temporary: _old, ...rest } = poolState;
	if (temporary > 0) return { ...rest, temporary };
	return storedPool.temporary === undefined ? rest : { ...rest, temporary: 0 };
}

function buildPoolUpdatePayload(
	existingPools: Record<string, unknown>,
	nextPools: Record<string, ChargePoolState>,
): Record<string, unknown> {
	const payload: Record<string, unknown> = {};

	for (const [poolId, poolState] of Object.entries(nextPools)) {
		payload[poolId] = withTemporarySpentFirst(poolState, existingPools[poolId]);
	}

	for (const existingPoolId of Object.keys(existingPools)) {
		if (existingPoolId in nextPools) continue;
		payload[existingPoolId] = new foundry.data.operators.ForcedDeletion();
	}

	return payload;
}

async function persistChargePoolMap(
	actor: CharacterActorLike,
	pools: ChargePoolMap,
): Promise<void> {
	const itemScopedPools: Record<string, ChargePoolState> = {};
	const actorScopedPools: Record<string, ChargePoolState> = {};

	for (const [poolId, poolState] of Object.entries(pools)) {
		if (poolId.startsWith('actor:')) {
			actorScopedPools[poolId] = poolState;
		} else {
			itemScopedPools[poolId] = poolState;
		}
	}

	const itemUpdates: Promise<unknown>[] = [];
	const itemPoolsByItemId = new Map<string, Record<string, ChargePoolState>>();

	for (const [_poolId, poolState] of Object.entries(itemScopedPools)) {
		const itemId = String(poolState.sourceItemId);
		if (!itemId) continue;

		let itemPools = itemPoolsByItemId.get(itemId);
		if (!itemPools) {
			itemPools = {};
			itemPoolsByItemId.set(itemId, itemPools);
		}
		itemPools[poolState.identifier] = poolState;
	}

	for (const item of actor.items.contents) {
		const itemId = normalizeIdentifier(item.id);
		if (itemId.length < 1) continue;

		const poolsToUpdate = itemPoolsByItemId.get(itemId) ?? {};
		const existingItemPools =
			(foundry.utils.getProperty(item, ChargePoolRuleConfig.flagPath) as Record<string, unknown>) ??
			{};
		const itemPoolUpdatePayload = buildPoolUpdatePayload(existingItemPools, poolsToUpdate);
		if (Object.keys(itemPoolUpdatePayload).length < 1) continue;

		itemUpdates.push(
			item.update(
				{
					[ChargePoolRuleConfig.flagPath]: itemPoolUpdatePayload,
				} as Record<string, unknown>,
				{
					[SYSTEM_ID]: {
						skipChargePoolSync: true,
					},
				} as Record<string, unknown>,
			),
		);
	}

	const existingActorPools =
		(foundry.utils.getProperty(actor, ChargePoolRuleConfig.flagPath) as Record<string, unknown>) ??
		{};
	const actorPoolUpdatePayload = buildPoolUpdatePayload(existingActorPools, actorScopedPools);
	if (Object.keys(actorPoolUpdatePayload).length > 0) {
		itemUpdates.push(
			actor.update(
				{
					[ChargePoolRuleConfig.flagPath]: actorPoolUpdatePayload,
				} as Record<string, unknown>,
				{
					[ChargePoolRuleConfig.flagScope]: {
						skipChargePoolSync: true,
					},
				} as Record<string, unknown>,
			),
		);
	}

	await Promise.all(itemUpdates);
}

/** The names of the features whose recoveries give the pool temporary uses. */
function temporaryUseSources(pool: ChargePoolState | undefined): string[] {
	const names = (pool?.recoveries ?? [])
		.filter((recovery) => recovery.temporary)
		.map((recovery) => recovery.source ?? pool?.sourceItemName ?? '')
		.filter((name) => name.length > 0);
	return [...new Set(names)];
}

function areRecoveryEntriesEqual(
	left: ChargeRecoveryEntry[],
	right: ChargeRecoveryEntry[],
): boolean {
	if (left.length !== right.length) return false;

	for (let index = 0; index < left.length; index += 1) {
		const leftEntry = left[index];
		const rightEntry = right[index];
		if (
			leftEntry.trigger !== rightEntry.trigger ||
			leftEntry.mode !== rightEntry.mode ||
			leftEntry.value !== rightEntry.value ||
			(leftEntry.temporary ?? false) !== (rightEntry.temporary ?? false) ||
			(leftEntry.source ?? '') !== (rightEntry.source ?? '')
		) {
			return false;
		}
	}

	return true;
}

function areChargePoolStatesEqual(left: ChargePoolState, right: ChargePoolState): boolean {
	return (
		left.id === right.id &&
		left.identifier === right.identifier &&
		left.scope === right.scope &&
		left.sourceItemId === right.sourceItemId &&
		left.sourceItemName === right.sourceItemName &&
		left.label === right.label &&
		left.current === right.current &&
		left.max === right.max &&
		(left.temporary ?? 0) === (right.temporary ?? 0) &&
		left.dieSize === right.dieSize &&
		left.icon === right.icon &&
		left.hidden === right.hidden &&
		left.showAsResource === right.showAsResource &&
		Boolean(left.hideMax) === Boolean(right.hideMax) &&
		Boolean(left.spentByFeaturesOnly) === Boolean(right.spentByFeaturesOnly) &&
		left.seeded === right.seeded &&
		areRecoveryEntriesEqual(left.recoveries, right.recoveries)
	);
}

function areChargePoolMapsEqual(left: ChargePoolMap, right: ChargePoolMap): boolean {
	const leftIds = Object.keys(left).sort();
	const rightIds = Object.keys(right).sort();
	if (leftIds.length !== rightIds.length) return false;

	for (let index = 0; index < leftIds.length; index += 1) {
		if (leftIds[index] !== rightIds[index]) return false;
		const poolId = leftIds[index];
		const leftPool = left[poolId];
		const rightPool = right[poolId];
		if (!rightPool) return false;
		if (!areChargePoolStatesEqual(leftPool, rightPool)) return false;
	}

	return true;
}

/**
 * Looks up a pool by its bare identifier, falling back to the actor-scoped id
 * so callers that only know the authored identifier find the pool whichever
 * scope it was declared at. Returns the matched key alongside the pool so the
 * caller can write back to the right entry.
 */
function findChargePoolByIdentifier(
	pools: ChargePoolMap,
	identifier: string,
): { key: string; pool: ChargePoolState } | null {
	const bareEntry = pools[identifier];
	if (bareEntry) return { key: identifier, pool: bareEntry };

	const actorScopedKey = buildChargePoolId('actor', identifier, '');
	const actorEntry = pools[actorScopedKey];
	if (actorEntry) return { key: actorScopedKey, pool: actorEntry };

	const [key, pool] =
		Object.entries(pools).find(
			([poolId, each]) => each.scope === 'item' && isItemPoolCopyOf(poolId, identifier),
		) ?? [];
	return key && pool ? { key, pool } : null;
}

export {
	poolIdOf,
	VALID_RECOVERY_TRIGGERS,
	VALID_RECOVERY_MODES,
	VALID_DIE_SIZES,
	isCharacterActor,
	toFiniteNonNegativeInteger,
	toNumericInput,
	clampCurrentToMax,
	normalizeIdentifier,
	normalizeIcon,
	buildChargePoolId,
	toChargePoolScope,
	toChargePoolDieSize,
	getChargePoolMapFromActor,
	getChargePoolRollData,
	resolveFormulaToInteger,
	normalizeRecoveries,
	getChargePoolDefinitions,
	buildEffectiveChargePoolMap,
	findChargePoolByIdentifier,
	getChargeConsumers,
	itemOffersFreeUse,
	getFixedChargeCostsByPool,
	findConflictingVariablePools,
	findUnofferableVariableSpends,
	getApplicableUsageTriggers,
	applyRecoveryTriggersToPools,
	resolveRecoveryTrigger,
	buildPoolUpdatePayload,
	persistChargePoolMap,
	areRecoveryEntriesEqual,
	areChargePoolStatesEqual,
	temporaryUseSources,
	areChargePoolMapsEqual,
};
