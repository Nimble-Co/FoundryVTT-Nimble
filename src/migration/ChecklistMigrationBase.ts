import { isCompendiumId, toPackSourceId } from './compendiumSourceId.js';
import { MigrationBase, type MigrationKind } from './MigrationBase.js';

/** Where every class feature the checklist passes touch lives. */
const FEATURE_PREFIX = 'Compendium.nimble.nimble-class-features.Item.';

type RuleSource = Record<string, unknown> & { type?: unknown; id?: unknown };
type EffectSource = Record<string, unknown> & { id?: unknown; type?: unknown };
type ItemEffectSource = Record<string, unknown> & { _id: string };

interface FeatureSpec {
	sourceId: string;
	/** Lowercased, for a copy that lost its compendium id. */
	name: string;
	/** The class a copy that lost its compendium id must belong to, when not the migration's own. */
	classIdentifier?: string;
	rules?: RuleSource[];
	/** Added only while the item carries no effect of its own. */
	effects?: EffectSource[];
	/** Card steps, each added unless the card has one with its id at the root. */
	steps?: EffectSource[];
	/** Active Effects of the item, each added unless the item has one with its `_id`. */
	itemEffects?: ItemEffectSource[];
	description?: { from: string; to: string };
	/** Runs before the other changes. False leaves the copy as it is. */
	prepare?: (source: any) => boolean;
}

/**
 * Whether the targets one rule reads take in every target another reads. The
 * `all` sentinel covers everything and is covered by nothing narrower.
 */
function coversSkills(existing: unknown, wanted: unknown): boolean {
	if (!Array.isArray(existing) || !Array.isArray(wanted) || wanted.length === 0) return false;
	if (existing.includes('all')) return true;
	return wanted.every((skill) => skill !== 'all' && existing.includes(skill));
}

/** The list a situational roll mode reads for each kind of check it can bend. */
/** Situational kinds of roll with no key to cover: one rule of the kind covers another. */
const KEYLESS_CHECK_TYPES = new Set(['initiative', 'escape', 'assess']);

const SITUATIONAL_TARGETS: Record<string, 'skills' | 'saves' | 'abilities'> = {
	skillCheck: 'skills',
	savingThrow: 'saves',
	abilityCheck: 'abilities',
};

/** An empty damage type list is every damage type. */
function coversDamageTypes(existing: unknown, wanted: unknown): boolean {
	if (!Array.isArray(existing) || !Array.isArray(wanted)) return false;
	if (existing.length === 0) return true;
	return wanted.length > 0 && wanted.every((type) => existing.includes(type));
}

function sign(value: unknown): number {
	return typeof value === 'number' ? Math.sign(value) : Number.NaN;
}

/**
 * Whether an active rule already changes the size of the same pool in the same
 * direction and under the same condition. A modifier that changes any other part
 * of a pool is matched by id only.
 */
function coversPoolMaxDelta(existing: RuleSource, wanted: RuleSource): boolean {
	const changesOnlyMax = ['dieSize', 'minFace'].every((field) => wanted[field] == null);
	const addsNoRefill = !Array.isArray(wanted.addRefills) || wanted.addRefills.length === 0;
	if (!changesOnlyMax || !addsNoRefill) return false;

	if (existing.disabled === true) return false;
	if (existing.poolType !== wanted.poolType) return false;
	if (existing.poolIdentifier !== wanted.poolIdentifier) return false;
	if (JSON.stringify(existing.predicate ?? {}) !== JSON.stringify(wanted.predicate ?? {})) {
		return false;
	}
	return sign(Number(existing.maxDelta)) === sign(Number(wanted.maxDelta));
}

/**
 * A rule already covering the same clause, whatever id it carries: a pool is
 * keyed by what it holds, a consumer by the pool it spends, an action by who
 * gains it, a roll mode by the skills it reads and the direction it bends, a
 * damage reduction by its mode and the damage types it covers, a pool size
 * change by the pool, the direction and the condition, a pending-Wound change
 * by who it watches and the cause it reads, and an unarmed damage formula by its
 * type alone, as the last one to run sets the value.
 */
function coversSameClause(existing: RuleSource, wanted: RuleSource): boolean {
	if (!existing || existing.type !== wanted.type) return false;

	switch (wanted.type) {
		case 'chargePool':
			return existing.identifier === wanted.identifier;
		case 'chargeConsumer':
			return existing.poolIdentifier === wanted.poolIdentifier;
		case 'actionDelta':
			return existing.target === wanted.target;
		case 'modifyPool':
			return coversPoolMaxDelta(existing, wanted);
		case 'unarmedDamage':
			return true;
		case 'pendingWound':
			// These rules add up and can split one clause, so any active one for the cause covers it.
			return (
				existing.disabled !== true &&
				(existing.watch ?? 'self') === (wanted.watch ?? 'self') &&
				['any', wanted.cause].includes(existing.cause ?? 'any')
			);
		case 'concentrationTrack':
			// One split of a caster's concentration per feature is the whole clause.
			return true;
		case 'damageReduction':
			return (
				existing.mode === wanted.mode && coversDamageTypes(existing.damageTypes, wanted.damageTypes)
			);
		case 'situationalRollMode': {
			if (existing.checkType !== wanted.checkType) return false;
			const targets = SITUATIONAL_TARGETS[String(wanted.checkType)];
			const covered = targets
				? coversSkills(existing[targets], wanted[targets])
				: KEYLESS_CHECK_TYPES.has(String(wanted.checkType));
			return covered && sign(existing.value) === sign(wanted.value);
		}
		case 'skillRollMode':
			return (
				existing.mode === wanted.mode &&
				coversSkills(existing.skills, wanted.skills) &&
				sign(existing.value) === sign(wanted.value)
			);
		default:
			return false;
	}
}

/** Whether a held rule keeps `wanted` from being added, by its id or by its clause. */
function isRuleCovered(held: RuleSource[], wanted: RuleSource): boolean {
	return held.some((rule) => rule?.id === wanted.id || coversSameClause(rule, wanted));
}

/**
 * Brings the existing copies of a class's features up to what the pack ships
 * after a checklist pass. A subclass names the class, the pass and the features.
 *
 * Matches on compendium source id, falling back to the class plus the feature
 * name for a copy stripped of one. Every write is guarded on the value a player
 * never touched still being there, so a GM's own rule, effect or description
 * survives, and a second run changes nothing.
 */
abstract class ChecklistMigrationBase extends MigrationBase {
	override readonly kind: MigrationKind = 'content';

	/** The `system.class` identifier a world copy keeps. */
	protected abstract readonly classIdentifier: string;

	/** Names the pass in the console line, as in `the Cheat pass`. */
	protected abstract readonly passName: string;

	protected abstract readonly features: FeatureSpec[];

	override async updateItem(source: any): Promise<void> {
		if (source?.type !== 'feature') return;

		const spec = this.#matchFeature(source);
		if (!spec || !source.system) return;
		if (spec.prepare?.(source) === false) return;

		const changed = [
			this.#addRules(source, spec),
			this.#addEffects(source, spec),
			this.#addSteps(source, spec),
			this.#addItemEffects(source, spec),
			this.#setDescription(source, spec),
		].some(Boolean);
		if (!changed) return;

		console.log(`Nimble Migration | ${source.name ?? spec.sourceId}: updated for ${this.passName}`);
	}

	/**
	 * A compendium id names the item outright, so a feature from another pack that
	 * shares a name is left alone. Anything else reads the class and the name, the
	 * pair a world copy keeps.
	 */
	#matchFeature(source: any): FeatureSpec | undefined {
		const sourceId = toPackSourceId(this.getSourceId(source));
		if (isCompendiumId(sourceId)) {
			return this.features.find((feature) => feature.sourceId === sourceId);
		}

		const name = typeof source.name === 'string' ? source.name.trim().toLowerCase() : '';
		return this.features.find(
			(feature) =>
				feature.name === name &&
				source.system?.class === (feature.classIdentifier ?? this.classIdentifier),
		);
	}

	/**
	 * Adds a rule the pack ships unless the item already carries it by id, or
	 * carries one covering the same clause under an id of its own. A GM who
	 * automated the feature by hand keeps their version, and every other rule on
	 * the item is left where it is.
	 */
	#addRules(source: any, spec: FeatureSpec): boolean {
		if (!spec.rules) return false;

		const system = source.system;
		if (system.rules == null) system.rules = [];
		if (!Array.isArray(system.rules)) return false;
		const existing: RuleSource[] = system.rules;
		// The rules added here must not cover each other.
		const held = [...existing];

		let changed = false;
		for (const wanted of spec.rules) {
			if (isRuleCovered(held, wanted)) continue;

			existing.push(foundry.utils.deepClone(wanted));
			changed = true;
		}
		return changed;
	}

	/** Only while the item carries no effect at all, so a GM's own card stands. */
	#addEffects(source: any, spec: FeatureSpec): boolean {
		if (!spec.effects) return false;

		const effects = source.system.activation?.effects;
		if (!Array.isArray(effects) || effects.length > 0) return false;

		for (const node of spec.effects) effects.push(foundry.utils.deepClone(node));
		return true;
	}

	#addSteps(source: any, spec: FeatureSpec): boolean {
		const held = source.system.activation?.effects;
		if (!spec.steps || !Array.isArray(held)) return false;

		const ids = new Set(held.map((step: EffectSource) => step?.id));
		const missing = spec.steps.filter((step) => !ids.has(step.id));
		for (const step of missing) held.push(foundry.utils.deepClone(step));
		return missing.length > 0;
	}

	#addItemEffects(source: any, spec: FeatureSpec): boolean {
		if (!spec.itemEffects) return false;
		if (source.effects == null) source.effects = [];
		if (!Array.isArray(source.effects)) return false;
		const held = new Set(source.effects.map((effect: { _id?: unknown }) => effect?._id));

		let changed = false;
		for (const effect of spec.itemEffects) {
			if (held.has(effect._id)) continue;
			source.effects.push(foundry.utils.deepClone(effect));
			changed = true;
		}
		return changed;
	}

	/** Only while the stored text is the one the pack used to ship. */
	#setDescription(source: any, spec: FeatureSpec): boolean {
		if (!spec.description) return false;
		if ((source.system.description ?? '') !== spec.description.from) return false;

		source.system.description = spec.description.to;
		return true;
	}
}

export { ChecklistMigrationBase, FEATURE_PREFIX, isRuleCovered };
export type { EffectSource, FeatureSpec, ItemEffectSource, RuleSource };
