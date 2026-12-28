import { describe, expect, it } from 'vitest';

import {
	type LevelStepActor,
	type LevelStepClass,
	type LevelStepSource,
	type LevelUpHistoryEntry,
	undoLevel,
} from '../levelStep.js';
import { planSubclassChange, type SubclassChangeItem } from '../subclassChange.js';

function entry(level: number, grantedFeatureIds: string[] = [], subclassId: string | null = null) {
	return {
		level,
		hpIncrease: 5,
		abilityIncreases: {},
		skillIncreases: {},
		hitDieAdded: true,
		classIdentifier: 'shadowmancer',
		grantedFeatureIds,
		grantedSpellIds: [],
		releasedFeatures: [],
		subclassId,
		schoolChoices: [],
		hpFollowingMax: 5,
	} as LevelUpHistoryEntry;
}

const pactFeature = (id: string): SubclassChangeItem => ({
	id,
	type: 'feature',
	system: { subclass: true, class: 'shadowmancer', group: 'pact-of-the-red-dragon' },
});

const source = (name: string): LevelStepSource => ({ name, type: 'feature', system: {} });

/** A level 7 Shadowmancer of the Red Dragon who takes Reaver by a drop. */
function reaverDrop() {
	const items: SubclassChangeItem[] = [
		{ id: 'pact', type: 'subclass' },
		pactFeature('rite'),
		pactFeature('burn'),
		pactFeature('by-hand'),
	];
	const history = [
		entry(2),
		entry(3, ['rite'], 'pact'),
		entry(4),
		entry(5),
		entry(6),
		entry(7, ['burn']),
	];
	let next = 0;
	const plan = planSubclassChange({
		items,
		history,
		parentClass: 'shadowmancer',
		outgoing: { id: 'pact', featureGroup: 'pact-of-the-red-dragon' },
		subclass: { name: 'Reaver', type: 'subclass', system: {} },
		featuresByLevel: new Map([
			[3, [source('Hollow One'), source('Bonescythe')]],
			[7, [source('Grim Harrow')]],
		]),
		newId: () => `new-${next++}`,
	});
	return { items, plan };
}

function heroAfter(items: SubclassChangeItem[], plan: ReturnType<typeof reaverDrop>['plan']) {
	const deleted = new Set(plan.deleteItemIds);
	const held = [
		...items.filter((item) => !deleted.has(item.id)),
		...plan.createItems.map((item) => ({ id: item._id as string, type: String(item.type) })),
	];
	const actor: LevelStepActor = {
		system: {
			attributes: { hp: { value: 40 }, hitDice: { '6': { current: 7, origin: [] } } },
			classData: { levels: Array(7).fill('shadowmancer') },
			skills: {},
			levelUpHistory: plan.history,
		},
		items: held,
	};
	const characterClass: LevelStepClass = {
		id: 'class',
		identifier: 'shadowmancer',
		system: { classLevel: 7, hitDieSize: 6, hpData: Array(7).fill(4) },
	};
	return { actor, characterClass };
}

describe('planSubclassChange', () => {
	it('removes the outgoing subclass and only the features its levels gave', () => {
		const { plan } = reaverDrop();
		expect(plan.deleteItemIds).toEqual(['pact', 'rite', 'burn']);
	});

	it('lets level down take back the features of that level', () => {
		const { items, plan } = reaverDrop();
		const { actor, characterClass } = heroAfter(items, plan);

		const undo = undoLevel(actor, characterClass, new Map(), () => 'restored');

		expect(undo?.deleteItemIds).toEqual(['new-3']);
	});

	it('lets level down to 2 take back the new subclass and its level 3 features', () => {
		const { items, plan } = reaverDrop();
		const { actor, characterClass } = heroAfter(items, plan);
		const level3 = plan.history.find((row) => row.level === 3) as LevelUpHistoryEntry;
		actor.system.levelUpHistory = plan.history.filter((row) => row.level <= 3);
		characterClass.system.classLevel = 3;

		const undo = undoLevel(actor, characterClass, new Map(), () => 'restored');

		expect(level3.subclassId).toBe('new-0');
		expect(undo?.deleteItemIds).toEqual(['new-0', 'new-1', 'new-2']);
	});
});
