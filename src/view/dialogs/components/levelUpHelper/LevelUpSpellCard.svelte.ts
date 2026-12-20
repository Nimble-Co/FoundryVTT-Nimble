import type { OnlyCostOption, SpellDisplayData } from '#types/components/LevelUpSpellCard.d.ts';
import type { SpellSystemData } from '#types/components/SpellReferenceCard.d.ts';
import type { SpellCostActorLike, SpellLike } from '#types/spellCost.d.ts';
import { flattenActivationEffects } from '#utils/activationEffects.js';
import formatActivationCostLabel from '#utils/combat/formatActivationCostLabel.js';
import localize from '#utils/localize.js';
import type { SpellIndexEntry } from '#utils/spell/getSpells.js';
import {
	formatSpellCostLabel,
	resolveEffectiveCastTier,
	resolvePinnedCastTier,
	resolveSpellCost,
} from '#utils/spell/spellCost.js';

/**
 * Extracts display data from a spell's system data for rendering in the card.
 */
function extractDisplayData(
	system: SpellSystemData,
	actor: SpellCostActorLike,
	spell: SpellLike,
	onlyCostOptions: readonly OnlyCostOption[],
	actorAfterLevelUp: unknown,
): SpellDisplayData {
	const { activationCostTypes } = CONFIG.NIMBLE;

	// Action cost
	let meta: string | null = null;
	const activation = system.activation;
	if (activation?.cost) {
		const { type: activationType } = activation.cost;
		if (activationType && activationType !== 'none') {
			meta = formatActivationCostLabel(activation.cost);

			if (!meta && activationType === 'special') {
				meta = activationCostTypes.special;
			}
		}
	}

	// Concentration
	const requiresConcentration = system.properties?.selected?.includes('concentration') ?? false;

	// Target type
	let targetType: string | null = null;
	if (activation) {
		if (activation.acquireTargetsFromTemplate) {
			targetType = localize('NIMBLE.ui.heroicActions.targetTypes.aoe');
		} else {
			const targetCount = activation.targets?.count ?? 1;
			if (targetCount === 0) targetType = localize('NIMBLE.ui.heroicActions.targetTypes.self');
			else if (targetCount === 1)
				targetType = localize('NIMBLE.ui.heroicActions.targetTypes.singleTarget');
			else if (targetCount === 2)
				targetType = localize('NIMBLE.ui.heroicActions.targetTypes.twoTargets');
			else
				targetType = localize('NIMBLE.ui.heroicActions.targetTypes.multiTarget', {
					count: String(targetCount),
				});
		}
	}

	// Range
	let spellRange: string | null = null;
	const props = system.properties ?? {};
	const selected = props.selected ?? [];
	if (selected.includes('range') && props.range?.max) {
		spellRange = localize('NIMBLE.ui.heroicActions.rangeDistance', {
			distance: String(props.range.max),
		});
	} else if (selected.includes('reach') && props.reach?.max) {
		spellRange = localize('NIMBLE.ui.heroicActions.reachDistance', {
			distance: String(props.reach.max),
		});
	}

	// The cost as this character would pay it: the tier in mana by default, or
	// the flat pool cost their class declares.
	const onlyCost = onlyCostOptions
		.find((option) => option.appliesToSpell(spell))
		?.costTextFor(actorAfterLevelUp);
	const costLabel =
		onlyCost ??
		formatSpellCostLabel(
			resolveSpellCost(actor, spell, {
				castTier: resolveEffectiveCastTier(spell, resolvePinnedCastTier(actor, spell)) ?? undefined,
			}),
		);

	// Damage/healing effect
	let effect: { formula: string; isHealing: boolean } | null = null;
	const effects = activation?.effects;
	const flattened = flattenActivationEffects(effects);
	for (const node of flattened) {
		const effectType = node.type;
		if (effectType !== 'damage' && effectType !== 'healing') continue;
		const formula = node.formula || node.roll;
		if (typeof formula === 'string' && formula.trim().length > 0) {
			effect = {
				formula: formula.trim(),
				isHealing: effectType === 'healing' || node.damageType === 'healing',
			};
			break;
		}
	}

	// Description
	const desc = system.description;
	const hasContent = (text: unknown): text is string =>
		typeof text === 'string' && text.replace(/<[^>]*>/g, '').trim().length > 0;

	const description = typeof desc === 'object' && desc !== null ? desc : null;

	return {
		meta,
		requiresConcentration,
		targetType,
		spellRange,
		costLabel,
		effect,
		baseEffect: hasContent(description?.baseEffect) ? description!.baseEffect! : null,
		higherLevelEffect: hasContent(description?.higherLevelEffect)
			? description!.higherLevelEffect!
			: null,
	};
}

/**
 * Creates reactive state for the LevelUpSpellCard component.
 *
 * Loads the full spell data asynchronously via fromUuid and extracts
 * display metadata. Manages the accordion expand/collapse state.
 */
export function createLevelUpSpellCardState(
	getSpell: () => SpellIndexEntry,
	getActor: () => SpellCostActorLike,
	getOnlyCostOptions: () => readonly OnlyCostOption[] = () => [],
	getActorAfterLevelUp: () => unknown = () => undefined,
) {
	let displayData = $state<SpellDisplayData | null>(null);
	let isExpanded = $state(false);

	$effect(() => {
		const spell = getSpell();
		const currentUuid = spell.uuid;
		const actor = getActor();
		const onlyCostOptions = getOnlyCostOptions();
		const actorAfterLevelUp = getActorAfterLevelUp() ?? actor;
		fromUuid(spell.uuid as `Item.${string}`)
			.then((item) => {
				if (!item || getSpell().uuid !== currentUuid) return;
				const system = (item as Item).system as unknown as SpellSystemData;
				displayData = extractDisplayData(
					system,
					actor,
					item as unknown as SpellLike,
					onlyCostOptions,
					actorAfterLevelUp,
				);
			})
			.catch((err) => {
				console.warn('Nimble | Failed to load spell data:', err);
			});
	});

	function toggleExpanded() {
		isExpanded = !isExpanded;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			toggleExpanded();
		}
	}

	return {
		get displayData() {
			return displayData;
		},
		get isExpanded() {
			return isExpanded;
		},
		toggleExpanded,
		handleKeydown,
	};
}
