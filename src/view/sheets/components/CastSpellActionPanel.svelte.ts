import type { SpellCostActorLike, SpellLike } from '#types/spellCost.d.ts';
import type { NimbleCharacter } from '../../../documents/actor/character.js';
import { onlyCostOfSpell } from '../../../managers/itemActivation/useOptionActivation.js';
import { flattenActivationEffects } from '../../../utils/activationEffects.js';
import formatActivationCostLabel from '../../../utils/combat/formatActivationCostLabel.js';
import { resourceCostText } from '../../../utils/cost/resourceCostWords.js';
import sortItems from '../../../utils/documents/sortItems.js';
import localize from '../../../utils/localize.js';
import { evaluateFormula as evalFormula } from '../../../utils/rolls/evaluateFormula.js';
import {
	createSpellCostResolver,
	formatSpellCostLabel,
	resolveEffectiveCastTier,
	resolvePinnedCastTier,
} from '../../../utils/spell/spellCost.js';
import filterItems from '../../dataPreparationHelpers/filterItems.js';
import { isCustomReaction } from './CustomReactionsPanel.svelte.js';

interface SpellEffect {
	formula: string;
	isHealing: boolean;
}

interface SpellEffects {
	baseEffect: string | null;
	higherLevelEffect: string | null;
}

/** System data for spell items */
interface SpellSystemData {
	activation?: {
		effects?: unknown[];
		cost?: { type: string; quantity: number };
		acquireTargetsFromTemplate?: boolean;
		targets?: { count: number };
	};
	properties?: {
		selected?: string[];
		reach?: { max?: number };
		range?: { max?: number };
	};
	description?: {
		baseEffect?: string;
		higherLevelEffect?: string;
	};
}

export function createSpellPanelState(
	getActor: () => NimbleCharacter,
	_getOnActivateItem: () => (cost: number) => Promise<void>,
) {
	const { activationCostTypes } = CONFIG.NIMBLE;
	let searchTerm = $state('');
	let expandedDescriptions = $state(new Set<string>());

	// ============================================================================
	// Formula Evaluation
	// ============================================================================

	function evaluateFormula(formula: string | undefined): string {
		return evalFormula(formula, getActor());
	}

	/** Helper to cast item system data */
	function getSystemData(item: Item): SpellSystemData {
		return item.system as unknown as SpellSystemData;
	}

	// ============================================================================
	// Spell Data
	// ============================================================================

	const spells = $derived(
		filterItems(getActor().reactive, ['spell'], searchTerm).filter((spell) => {
			// Reaction spells are surfaced under Heroic Reactions > Custom Reactions instead.
			if (isCustomReaction(spell as unknown as Item)) return false;
			const costType = getSystemData(spell).activation?.cost?.type;
			return costType !== 'minute' && costType !== 'hour';
		}),
	);

	function getSpellEffect(spell: Item): SpellEffect | null {
		const effects = getSystemData(spell).activation?.effects;
		const flattened = flattenActivationEffects(effects);

		for (const node of flattened) {
			const effectType = node.type;
			if (effectType !== 'damage' && effectType !== 'healing') continue;

			const formula = node.formula || node.roll;
			if (typeof formula === 'string' && formula.trim().length > 0) {
				return {
					formula: evaluateFormula(formula.trim()),
					isHealing: effectType === 'healing' || node.damageType === 'healing',
				};
			}
		}

		return null;
	}

	// One resolver per spell list, so the pool map and the cost formula are
	// evaluated once per render rather than once per spell.
	const spellCostLabels = $derived.by(() => {
		const actor = getActor() as unknown as SpellCostActorLike;
		const resolveCost = createSpellCostResolver(actor);
		return new Map<unknown, string | null>(
			spells.map((spell) => {
				const spellLike = spell as unknown as SpellLike;
				const onlyCost = onlyCostOfSpell(actor as never, spell);
				if (onlyCost) return [spell, resourceCostText(onlyCost.kind, onlyCost.amount)];
				const cost = resolveCost(spellLike, {
					castTier:
						resolveEffectiveCastTier(spellLike, resolvePinnedCastTier(actor, spellLike)) ??
						undefined,
				});
				return [spell, formatSpellCostLabel(cost)];
			}),
		);
	});

	/**
	 * The cost of casting the spell as the actor would actually pay it: the
	 * spell's tier in mana by default, or the flat pool cost the actor's class
	 * declares. Returns null when the cast is free, so the indicator is omitted.
	 * Only spells in this panel's list have a label.
	 */
	function getSpellCostLabel(spell: Item): string | null {
		if (!spellCostLabels.has(spell)) {
			throw new Error(`Spell cost requested for a spell outside the panel: ${spell.name}`);
		}
		return spellCostLabels.get(spell) ?? null;
	}

	function getSpellMetadata(spell: Item): string | null {
		const activation = getSystemData(spell).activation;
		if (!activation?.cost) return null;

		const { type: activationType } = activation.cost;

		if (!activationType || activationType === 'none') return null;

		const label = formatActivationCostLabel(activation.cost);
		if (label) return label;

		if (activationType === 'special') {
			return activationCostTypes.special;
		}

		return null;
	}

	function getSpellRange(spell: Item): string | null {
		const props = getSystemData(spell).properties ?? {};
		const selected = props.selected ?? [];

		if (selected.includes('range') && props.range?.max) {
			return localize('NIMBLE.ui.heroicActions.rangeDistance', {
				distance: String(props.range.max),
			});
		}
		if (selected.includes('reach') && props.reach?.max) {
			return localize('NIMBLE.ui.heroicActions.reachDistance', {
				distance: String(props.reach.max),
			});
		}
		return null;
	}

	function getSpellTargetType(spell: Item): string | null {
		const activation = getSystemData(spell).activation;
		if (!activation) return null;

		if (activation.acquireTargetsFromTemplate) {
			return localize('NIMBLE.ui.heroicActions.targetTypes.aoe');
		}

		const targetCount = activation.targets?.count ?? 1;

		if (targetCount === 0) {
			return localize('NIMBLE.ui.heroicActions.targetTypes.self');
		}
		if (targetCount === 1) {
			return localize('NIMBLE.ui.heroicActions.targetTypes.singleTarget');
		}
		if (targetCount === 2) {
			return localize('NIMBLE.ui.heroicActions.targetTypes.twoTargets');
		}
		return localize('NIMBLE.ui.heroicActions.targetTypes.multiTarget', {
			count: String(targetCount),
		});
	}

	function hasContent(text: unknown): text is string {
		if (!text || typeof text !== 'string') return false;
		const stripped = text.replace(/<[^>]*>/g, '').trim();
		return stripped.length > 0;
	}

	function getSpellEffects(spell: Item): SpellEffects | null {
		const desc = getSystemData(spell).description;
		if (!desc) return null;

		const baseEffect = desc.baseEffect;
		const higherLevelEffect = desc.higherLevelEffect;

		const hasBase = hasContent(baseEffect);
		const hasHigher = hasContent(higherLevelEffect);

		if (!hasBase && !hasHigher) return null;

		return {
			baseEffect: hasBase ? baseEffect : null,
			higherLevelEffect: hasHigher ? higherLevelEffect : null,
		};
	}

	function toggleDescription(spellId: string, event: Event): void {
		event.stopPropagation();
		const newSet = new Set(expandedDescriptions);
		if (newSet.has(spellId)) {
			newSet.delete(spellId);
		} else {
			newSet.add(spellId);
		}
		expandedDescriptions = newSet;
	}

	function handleKeydown(event: KeyboardEvent, callback: () => void): void {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			callback();
		}
	}

	async function handleSpellClick(spellId: string): Promise<unknown> {
		return getActor().activateItem(spellId);
	}

	return {
		get searchTerm() {
			return searchTerm;
		},
		set searchTerm(value: string) {
			searchTerm = value;
		},
		get expandedDescriptions() {
			return expandedDescriptions;
		},
		get spells() {
			return spells;
		},
		sortItems,
		getSpellEffect,
		getSpellCostLabel,
		getSpellMetadata,
		getSpellRange,
		getSpellTargetType,
		getSpellEffects,
		toggleDescription,
		handleKeydown,
		handleSpellClick,
	};
}
