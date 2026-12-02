import type { KeepGroup } from '../../models/activeEffect/nimbleEffectChoices.js';

export interface GroupedItem {
	type?: string;
	system?: { featureType?: string; objectType?: string } | null;
}

const FEATURE_GROUPS: Record<string, KeepGroup> = {
	ancestry: 'ancestry',
	background: 'ancestry',
	boon: 'boons',
};

const OBJECT_GROUPS: Record<string, KeepGroup> = {
	weapon: 'weapons',
	armor: 'armor',
	shield: 'armor',
};

const TYPE_GROUPS: Record<string, KeepGroup> = {
	spell: 'spells',
	ancestry: 'ancestry',
	ancestryBonus: 'ancestry',
	background: 'ancestry',
	boon: 'boons',
	monsterFeature: 'monsterAbilities',
};

/** The group of an item in "Features, spells and items", or null for a class or subclass, which always stays. */
export function keepGroupOf({ type, system }: GroupedItem): KeepGroup | null {
	if (type === 'class' || type === 'subclass') return null;
	if (type === 'feature') return FEATURE_GROUPS[system?.featureType ?? ''] ?? 'classFeatures';
	if (type === 'object') return OBJECT_GROUPS[system?.objectType ?? ''] ?? 'otherItems';
	return TYPE_GROUPS[type ?? ''] ?? 'otherItems';
}
