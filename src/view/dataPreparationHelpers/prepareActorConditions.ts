import { isDormantCondition } from '../../utils/actor/dormantConditions.js';
import { stacksOf } from '../../utils/actor/effectStacks.js';
import { deriveDurationDetails, expandDurationLabel } from '../../utils/formatDuration.js';
import localize from '../../utils/localize.js';
import shouldListCondition from '../../utils/shouldListCondition.js';
import { effectLastsUntil, escapeOf } from './effectLastsUntil.js';

export type ActorCondition = {
	id: string;
	name: string;
	img: string;
	descriptionHtml: string;
	active: boolean;
	isOverlay: boolean;
	durationLabel: string;
	durationSortMs: number | null;
	sourceLabel: string;
	/** the document that made the effect; null when the effect has no origin */
	originName: string | null;
	/** how long it lasts, as the holder reads it; empty for no end */
	lastsUntil: string;
	/** the effect that gives the condition; null for one the system sets */
	effectId: string | null;
	/** the user owns the effect and it has an Escape DC */
	escape: { dc: number | null } | null;
	/** the stacks of that effect, when it has Stacks on */
	stacks?: number;
	/** on, but the creature is immune to it: it does nothing now */
	dormant: boolean;
	tooltipHtml: string;
};

type ActorWithConditionsMetadata = Actor.Implementation & {
	conditionsMetadata?: {
		active?: Set<string>;
		overlay?: Set<string>;
	};
};

type ConditionEffectCandidate = {
	durationLabel: string;
	durationSortMs: number | null;
	sourceName: string | null;
	originName: string | null;
	lastsUntil: string;
	effectId: string | null;
	escape: { dc: number | null } | null;
	stacks?: number;
};

function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

function getEffectSourceName(effect: ActiveEffect): string | null {
	const directSourceName =
		(effect as ActiveEffect & { sourceName?: string }).sourceName ??
		(effect as ActiveEffect & { _sourceName?: string })._sourceName;
	if (typeof directSourceName === 'string' && directSourceName.length > 0) {
		return directSourceName;
	}

	const fallbackSource = (effect as ActiveEffect & { name?: string }).name;
	if (typeof fallbackSource === 'string' && fallbackSource.length > 0) {
		return fallbackSource;
	}

	return null;
}

function getBestEffectCandidate(
	effects: ActiveEffect[],
	holder: Actor.Implementation,
): ConditionEffectCandidate {
	const candidates = effects.map((effect) => {
		const duration = deriveDurationDetails(
			(
				effect as ActiveEffect & {
					duration?: { remaining?: number; seconds?: number; rounds?: number; turns?: number };
				}
			).duration,
		);

		return {
			durationLabel: duration.label,
			durationSortMs: duration.sortMs,
			sourceName: getEffectSourceName(effect),
			originName: effect.origin ? getEffectSourceName(effect) : null,
			lastsUntil: effectLastsUntil(effect as never, holder),
			effectId: effect.id ?? null,
			escape: escapeOf(effect),
			stacks: stacksOf(effect.system)?.count,
		};
	});

	const timedCandidates = candidates.filter(
		(candidate) => typeof candidate.durationSortMs === 'number',
	) as Array<ConditionEffectCandidate & { durationSortMs: number }>;
	if (timedCandidates.length > 0) {
		timedCandidates.sort((a, b) => a.durationSortMs - b.durationSortMs);
		return timedCandidates[0];
	}

	return (
		candidates[0] ?? {
			durationLabel: '∞',
			durationSortMs: null,
			sourceName: null,
			originName: null,
			lastsUntil: '',
			effectId: null,
			escape: null,
		}
	);
}

function buildConditionTooltip(
	condition: Pick<ActorCondition, 'name' | 'descriptionHtml' | 'durationLabel' | 'sourceLabel'>,
): string {
	const conditionTag = localize('NIMBLE.ui.condition');
	const durationTagLabel = localize('NIMBLE.ui.duration');
	const sourceTagLabel = localize('NIMBLE.ui.source');
	const unlimitedText = localize('NIMBLE.ui.unlimited');
	const description =
		condition.descriptionHtml || localize('NIMBLE.ui.conditionDescriptionUnavailable');
	const escapedName = escapeHtml(condition.name);
	const escapedConditionTag = escapeHtml(conditionTag);
	const expandedDurationLabel = expandDurationLabel(condition.durationLabel, localize);
	const escapedDurationLabel = escapeHtml(
		condition.durationLabel === '∞' ? unlimitedText : expandedDurationLabel,
	);
	const escapedSourceLabel = escapeHtml(condition.sourceLabel);
	const escapedDurationTagLabel = escapeHtml(durationTagLabel);
	const escapedSourceTagLabel = escapeHtml(sourceTagLabel);

	return `
		<header class="nimble-tooltip__enricher-header">
			<h3 class="nimble-tooltip__enricher-heading">${escapedName}</h3>
			<span class="nimble-tooltip__tag">${escapedConditionTag}</span>
		</header>
		<div class="nimble-tooltip__tag-group">
			<span class="nimble-tooltip__tag nimble-tooltip__tag--item">${escapedDurationTagLabel}: ${escapedDurationLabel}</span>
			<span class="nimble-tooltip__tag nimble-tooltip__tag--item">${escapedSourceTagLabel}: ${escapedSourceLabel}</span>
		</div>
		<section class="nimble-tooltip__description-wrapper">
			${description}
		</section>
	`.trim();
}

export default function prepareActorConditions(
	actor: Actor.Implementation | null,
	options: { includeInactive?: boolean; includeEffectStatuses?: boolean } = {},
): ActorCondition[] {
	if (!actor) return [];
	const { includeInactive = false, includeEffectStatuses = false } = options;

	const actorWithMetadata = actor as ActorWithConditionsMetadata;
	const activeConditions = actorWithMetadata.conditionsMetadata?.active ?? new Set<string>();
	const overlayConditions = actorWithMetadata.conditionsMetadata?.overlay ?? new Set<string>();
	const conditionDescriptions = CONFIG.NIMBLE.conditionDescriptions ?? {};
	const effectConditions = new Map<string, ActiveEffect[]>();
	const actorEffects = Array.from((actor.effects ?? []) as Iterable<ActiveEffect>);
	const sourceNoneText = localize('NIMBLE.ui.sourceNone');

	for (const effect of actorEffects) {
		const statuses = effect.statuses;
		if (!statuses) continue;

		for (const statusId of statuses) {
			const existing = effectConditions.get(statusId) ?? [];
			existing.push(effect);
			effectConditions.set(statusId, existing);
		}
	}

	const selectableConditionIds = Object.keys(CONFIG.NIMBLE.conditions ?? {}).filter((conditionId) =>
		shouldListCondition(conditionId, activeConditions),
	);

	const conditionIds = includeInactive
		? new Set([...selectableConditionIds, ...activeConditions])
		: includeEffectStatuses
			? new Set([...activeConditions, ...effectConditions.keys()])
			: new Set(activeConditions);

	const conditions = [...conditionIds].map((conditionId) => {
		const matchingEffects = effectConditions.get(conditionId) ?? [];
		const metadata = game.nimble.conditions.get(conditionId);
		const fallbackName =
			CONFIG.NIMBLE.conditions?.[conditionId] ?? (matchingEffects[0]?.name || conditionId);
		const fallbackImage =
			CONFIG.NIMBLE.conditionDefaultImages?.[conditionId] ?? (matchingEffects[0]?.img || '');
		const bestEffect = getBestEffectCandidate(matchingEffects, actor);
		const sourceLabel = bestEffect.sourceName ?? sourceNoneText;
		const descriptionHtml = conditionDescriptions[conditionId] ?? '';
		const baseCondition = {
			id: conditionId,
			name: metadata?.name ?? fallbackName,
			img: metadata?.img ?? fallbackImage,
			descriptionHtml,
			active: activeConditions.has(conditionId) || matchingEffects.length > 0,
			isOverlay: overlayConditions.has(conditionId),
			durationLabel: bestEffect.durationLabel,
			durationSortMs: bestEffect.durationSortMs,
			sourceLabel,
		};

		return {
			...baseCondition,
			originName: bestEffect.originName,
			lastsUntil: bestEffect.lastsUntil,
			effectId: bestEffect.effectId,
			escape: bestEffect.escape,
			stacks: bestEffect.stacks,
			dormant: baseCondition.active && isDormantCondition(actor, conditionId),
			tooltipHtml: buildConditionTooltip(baseCondition),
		};
	});

	return conditions.sort((a, b) => a.name.localeCompare(b.name));
}
