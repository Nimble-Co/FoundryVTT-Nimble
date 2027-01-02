/**
 * The plain copies of Foundry documents that both sheet adapters give the view model.
 * Only the adapters import this file: it reads Foundry.
 */
import { stacksOf } from '#utils/actor/effectStacks.js';
import { actorTransformIdOf } from '#utils/actorTransformation/actorTransformPart.js';
import type { UsableItem } from '#utils/actorTransformation/unusableReason.js';
import { poolsLostOnEnd } from '#utils/dicePool/poolsEmptiedAtEnd.js';
import { userItemName } from '#utils/documents/userItemName.js';
import { deriveDurationDetails, expandDurationLabel, NO_END_LABEL } from '#utils/formatDuration.js';
import localize from '#utils/localize.js';
import { grantedSpellLinkOf } from '#utils/spell/grantedSpellLink.js';
import { castManaOf } from '#utils/spell/spellCost.js';
import { summonIdOfLifetime } from '#utils/summons/summonLifetime.js';
import {
	effectLastsUntil,
	escapeOf,
	originName,
} from '#view/dataPreparationHelpers/effectLastsUntil.js';
import type { ActorCondition } from '#view/dataPreparationHelpers/prepareActorConditions.js';
import { onlyCostOfSpell } from '../../../managers/itemActivation/useOptionActivation.js';
import { CONDITIONS_CHANGED_HOOK } from '../../../settings/customConditionSettings.js';
import { plainText } from './plainText.ts';
import type { ConditionLike, EffectLike, ItemLike, RuleLike } from './sheetSource.ts';

type AnyRecord = Record<string, unknown>;

/** Item effects and the condition list are not on `actor.reactive`, so these hooks redraw them. */
export const EFFECT_HOOKS = [
	'createActiveEffect',
	'updateActiveEffect',
	'deleteActiveEffect',
	CONDITIONS_CHANGED_HOOK,
];

/** Calls the listener on each hook; the function that it gives back stops that. */
export function registerRedrawHooks(names: string[], listener: () => void): () => void {
	const hooks = Hooks as unknown as {
		on: (hook: string, listener: () => void) => number;
		off: (hook: string, id: number) => void;
	};
	const ids = names.map((name) => [name, hooks.on(name, listener)] as const);
	return () => {
		for (const [name, id] of ids) hooks.off(name, id);
	};
}

/** The amount is the one the rule applied in data preparation; the sheet does not work it out again. */
function ruleLike(
	rule: AnyRecord & {
		appliesTo?: () => boolean;
		toObject?: () => AnyRecord;
		appliedAmount?: number;
	},
): RuleLike {
	const fields = rule.toObject?.() ?? {};
	const amount = typeof rule.appliedAmount === 'number' ? rule.appliedAmount : undefined;
	return {
		id: String(rule.id ?? ''),
		type: String(rule.type ?? ''),
		active: rule.disabled !== true && (rule.appliesTo?.() ?? true),
		amount,
		fields,
	};
}

function rulesOf(document: unknown): RuleLike[] {
	const rules = (document as { rules?: Map<string, AnyRecord> }).rules;
	return rules ? [...rules.values()].map(ruleLike) : [];
}

export function itemLike(item: Item): ItemLike {
	const link = grantedSpellLinkOf(item);
	const compendiumSource = (item as { _stats?: { compendiumSource?: string | null } })._stats
		?.compendiumSource;
	return {
		id: item.id ?? '',
		uuid: item.uuid ?? '',
		name: userItemName(item),
		img: item.img ?? '',
		type: item.type,
		system: item.system as unknown as AnyRecord,
		rules: rulesOf(item),
		unusable: !!(item as UsableItem).unusable,
		replacedBy: (item as UsableItem).replacedBy || undefined,
		formId: actorTransformIdOf(item) ?? undefined,
		grantedBy: link?.item,
		...(item.type === 'spell' && link && item.parent
			? {
					castMana: onlyCostOfSpell(item.parent as never, item)
						? 0
						: castManaOf(item.parent as never, item as never),
				}
			: {}),
		compendiumSource: typeof compendiumSource === 'string' ? compendiumSource : undefined,
	};
}

export type EffectDocument = ActiveEffect & {
	parent?: { documentName?: string; id?: string | null } | null;
	isTemporary?: boolean;
	description?: string;
	duration?: Parameters<typeof deriveDurationDetails>[0];
};

/** An effect on the actor itself is temporary, also when an item put it there. */
function isTemporary(effect: EffectDocument, onItem: boolean): boolean {
	if (!onItem) return true;
	if (typeof effect.isTemporary === 'boolean') return effect.isTemporary;
	const duration = effect.duration as { remaining?: number; rounds?: number } | undefined;
	return (
		typeof duration?.remaining === 'number' ||
		(typeof duration?.rounds === 'number' && duration.rounds > 0)
	);
}

function durationWords(label: string): string {
	return label === NO_END_LABEL ? '' : expandDurationLabel(label, (key) => localize(key));
}

function holderOf(effect: EffectDocument): { uuid?: string | null } | null {
	return (effect as unknown as { actor?: { uuid?: string | null } | null }).actor ?? null;
}

export function effectLike(effect: EffectDocument): EffectLike {
	const itemId = effect.parent?.documentName === 'Item' ? (effect.parent.id ?? null) : null;
	return {
		id: effect.id ?? '',
		name: effect.name ?? '',
		img: effect.img ?? '',
		disabled: effect.disabled === true,
		suppressed: effect.isSuppressed === true,
		statuses: [...(effect.statuses ?? [])],
		origin: (effect.origin as string | null) ?? null,
		itemId,
		temporary: isTemporary(effect, !!itemId),
		duration: durationWords(deriveDurationDetails(effect.duration).label),
		lastsUntil: effectLastsUntil(effect as never, holderOf(effect)),
		sourceName: originName(effect as never),
		escape: escapeOf(effect as never),
		description: plainText(effect.description ?? ''),
		poolsLost: poolsLostOnEnd(effect as never),
		stacks: stacksOf(effect.system)?.count,
		rules: rulesOf(effect),
		bookkeeping: summonIdOfLifetime(effect) !== null,
	};
}

export function conditionLike(condition: ActorCondition): ConditionLike {
	return {
		id: condition.id,
		name: condition.name,
		img: condition.img,
		active: condition.active,
		description: plainText(condition.descriptionHtml),
		duration: durationWords(condition.durationLabel),
		lastsUntil: condition.active ? condition.lastsUntil : '',
		source: condition.active ? (condition.originName ?? '') : '',
		effectId: condition.active ? condition.effectId : null,
		escape: condition.active ? condition.escape : null,
		stacks: condition.active ? condition.stacks : undefined,
		...(condition.dormant ? { dormant: true } : {}),
	};
}
