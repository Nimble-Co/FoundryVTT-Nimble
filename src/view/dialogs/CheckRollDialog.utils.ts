import type { RollDialogType } from '#types/components/CheckRollDialog.d.ts';
import {
	countsAsAlly,
	type MeasureSpaces,
	measureOnGrid,
	rollerTokenOf,
	type ScannedToken,
} from '#utils/reroll/rerollAllies.js';
import { ESCAPE_ROLL_TAG } from '#utils/rolls/rollTags.js';
import type { SituationalRollModeRule } from '../../models/rules/situationalRollMode.js';
import localize from '../../utils/localize.js';

/**
 * Discovery helper for the `situationalRollMode` rule. The check roll dialog uses it to
 * list the roll mode adjustments the roller can opt into for the roll being configured.
 */

export interface SituationalRollModeOption {
	/**
	 * Stable per-roll key for the dialog's selection map and `{#each}`. Rule ids are
	 * only unique within an item, so two copies of the same item (or copy-pasted
	 * homebrew) would collide on `rule.id` alone; scoping by the owning item's uuid
	 * keeps them distinct.
	 */
	key: string;
	label: string;
	/** Image path for the icon shown beside the option: the granting item's artwork. */
	icon: string;
	/** Roll mode adjustment: positive for advantage, negative for disadvantage. */
	value: number;
	/** Ticked when the window opens: only the tags of this roll make the rule apply. */
	on: boolean;
}

interface RollingActor {
	rules?: unknown[];
	getDomain?(): Set<string>;
}

export interface SituationalRollContext {
	type: RollDialogType;
	abilityKey?: string | undefined;
	saveKey?: string | undefined;
	skillKey?: string | undefined;
	/** Tags of this roll for rule predicates, such as `save:keep:concentration`. */
	rollTags?: readonly string[] | undefined;
}

function targetKeyFor(context: SituationalRollContext): string | undefined {
	switch (context.type) {
		case 'savingThrow':
			return context.saveKey;
		case 'abilityCheck':
			return context.abilityKey;
		case 'skillCheck':
			return context.skillKey;
		default:
			return undefined;
	}
}

interface SkillRollModeLike {
	type?: string;
	parentDocument?: { uuid?: string } | null;
	stepFor?(skill: string): number;
}

interface AllyRule {
	token: ScannedToken;
	rule: SituationalRollModeRule;
}

function situationalRules(rules: readonly unknown[] | undefined): SituationalRollModeRule[] {
	return ((rules ?? []) as SituationalRollModeRule[]).filter(
		(rule) => rule.type === 'situationalRollMode' && rule.offersAdjustment(),
	);
}

function optionOf(rule: SituationalRollModeRule, keyPrefix: string): SituationalRollModeOption {
	return {
		key: `${keyPrefix}:${rule.id}`,
		label:
			rule.label || rule.parentDocument?.name || localize('NIMBLE.ruleTypes.situationalRollMode'),
		icon: rule.iconPath(),
		value: rule.perStack ? rule.value * rule.stacks : rule.value,
		on: false,
	};
}

/** An Assess tick whose feature already gives this skill check the same step with a Skill Roll Mode. */
function featureAlreadyGives(
	rules: readonly unknown[],
	tick: SituationalRollModeRule,
	context: SituationalRollContext,
): boolean {
	if (tick.checkType !== 'assess' || context.type !== 'skillCheck' || !context.skillKey) {
		return false;
	}
	const feature = tick.parentDocument?.uuid;
	if (!feature) return false;
	const skill = context.skillKey;
	return (rules as SkillRollModeLike[]).some(
		(rule) =>
			rule.type === 'skillRollMode' &&
			rule.parentDocument?.uuid === feature &&
			Math.sign(rule.stepFor?.(skill) ?? 0) === Math.sign(tick.value),
	);
}

/** On an Escape roll, a feature's Escape tick stands for its save or check tick. */
function escapeTickCovers(
	rules: readonly SituationalRollModeRule[],
	tick: SituationalRollModeRule,
	tags: readonly string[],
): boolean {
	if (tick.checkType === 'escape' || !tags.includes(ESCAPE_ROLL_TAG)) return false;
	const feature = tick.parentDocument?.uuid;
	return rules.some(
		(rule) => rule.checkType === 'escape' && !!feature && rule.parentDocument?.uuid === feature,
	);
}

/**
 * The situational rules of the roller's allies that reach the roller: on the roller's scene, not
 * hidden, on the roller's side, and within the rule's Allies within. The roller is no ally of
 * itself. A roller with no token has none.
 */
function allyRules(actor: unknown, measure: MeasureSpaces): AllyRule[] {
	const rollerToken = rollerTokenOf(actor);
	const sceneTokens = rollerToken?.parent?.tokens;
	if (!rollerToken || !sceneTokens) return [];
	const rollerActorUuid = rollerToken.actor?.uuid;
	const found: AllyRule[] = [];
	for (const token of sceneTokens) {
		const ally = token.actor;
		if (!ally || token.hidden || token.uuid === rollerToken.uuid) continue;
		if (ally.uuid === rollerActorUuid || !countsAsAlly(rollerToken, token)) continue;
		const reaching = situationalRules(ally.rules).filter((rule) => rule.allyReach() > 0);
		if (!reaching.length) continue;
		const spaces = measure(rollerToken, token);
		for (const rule of reaching) if (spaces <= rule.allyReach()) found.push({ token, rule });
	}
	return found;
}

/**
 * Returns the situational adjustments offered to `actor` for the roll described by
 * `context`. An adjustment is offered when its predicate passes, its check type and
 * target key match the roll, and its value is non-zero. The predicate also reads the
 * roll's own tags; an adjustment that only those tags make apply starts ticked. A
 * feature that already gives the roll the same step offers no tick. Allies within
 * reach of a rule add its tick with their name; its predicate reads its owner.
 */
export function getSituationalRollModeOptions(
	actor: RollingActor | null | undefined,
	context: SituationalRollContext,
	measure: MeasureSpaces = measureOnGrid,
): SituationalRollModeOption[] {
	if (!actor) return [];

	const targetKey = targetKeyFor(context);
	const tags = context.rollTags ?? [];
	const domain = tags.length ? [...(actor.getDomain?.() ?? []), ...tags] : undefined;

	const options: SituationalRollModeOption[] = [];
	const own = situationalRules(actor.rules);
	for (const rule of own) {
		if (!rule.matchesRoll(context.type, targetKey, tags)) continue;
		if (escapeTickCovers(own, rule, tags)) continue;
		if (!rule.appliesTo(domain)) continue;
		if (featureAlreadyGives(actor.rules ?? [], rule, context)) continue;
		options.push({
			...optionOf(rule, rule.parentDocument?.uuid ?? ''),
			on: !!domain && !rule.appliesTo(),
		});
	}

	for (const { token, rule } of allyRules(actor, measure)) {
		if (!rule.matchesRoll(context.type, targetKey, tags)) continue;
		if (!rule.appliesTo()) continue;
		const option = optionOf(rule, `${token.uuid}:${rule.parentDocument?.uuid ?? ''}`);
		options.push({
			...option,
			label: localize('NIMBLE.checkRollDialog.situationalRollMode.fromAlly', {
				label: option.label,
				name: token.name ?? token.actor?.name ?? '',
			}),
		});
	}

	return options;
}
