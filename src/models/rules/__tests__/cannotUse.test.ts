import { describe, expect, it, vi } from 'vitest';
import { CannotUseRule } from '../cannotUse.js';

function makeActor() {
	const actor = Object.create(Actor.prototype) as {
		system: Record<string, unknown>;
		getRollData: () => object;
		getDomain: () => Set<string>;
	};
	Object.assign(actor, {
		system: {},
		getRollData: vi.fn(() => ({})),
		getDomain: vi.fn(() => new Set<string>()),
	});
	return actor;
}

function makeRule(actions: string[], parent: object, { passes = true }: { passes?: boolean } = {}) {
	const rule = new CannotUseRule(
		{
			actions,
			id: 'r',
			label: '',
			identifier: '',
			priority: 1,
			predicate: {},
			type: 'cannotUse',
		} as never,
		{ parent: parent as never, strict: false },
	);
	(rule as { actions: string[] }).actions = actions;
	Object.defineProperty(rule, 'parent', { get: () => parent, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => ({ size: passes ? 0 : 1, test: () => passes }),
		configurable: true,
	});
	return rule;
}

const itemOn = (actor: object | null, name = 'Heavy Chains') => ({
	name,
	actor,
	isEmbedded: !!actor,
	uuid: 'Actor.a.Item.i',
	getDomain: () => new Set<string>(),
});
const effectOn = (target: object, name: string) => ({
	documentName: 'ActiveEffect',
	name,
	target,
	parent: target,
	uuid: 'Actor.a.ActiveEffect.e',
});

describe('CannotUseRule', () => {
	it('names its item and the actions it stops', () => {
		const actor = makeActor();
		makeRule(['defend', 'interpose'], itemOn(actor)).afterPrepareData();
		expect(actor.system.cannotUse).toEqual([
			{ actions: ['defend', 'interpose'], source: 'Heavy Chains' },
		]);
	});

	it('names its effect, for an effect that was applied or that an item keeps on', () => {
		const actor = makeActor();
		makeRule(['help'], effectOn(actor, 'Silenced')).afterPrepareData();
		makeRule(['opportunityAttack'], effectOn(actor, 'Slowed')).afterPrepareData();
		expect(actor.system.cannotUse).toEqual([
			{ actions: ['help'], source: 'Silenced' },
			{ actions: ['opportunityAttack'], source: 'Slowed' },
		]);
	});

	it('marks the Form it belongs to, from the effect of the Form or a part of it', () => {
		const actor = makeActor();
		const form = {
			...effectOn(actor, 'Beast of Nightmares'),
			id: 'nightmare',
			system: { form: {} },
		};
		const part = {
			...itemOn(actor, 'Sting'),
			flags: { nimble: { form: 'nightmare' } },
		};
		makeRule(['defend', 'interpose'], form).afterPrepareData();
		makeRule(['help'], part).afterPrepareData();
		expect(actor.system.cannotUse).toEqual([
			{ actions: ['defend', 'interpose'], source: 'Beast of Nightmares', formId: 'nightmare' },
			{ actions: ['help'], source: 'Sting', formId: 'nightmare' },
		]);
	});

	it('stops nothing when its condition fails, it has no action, it is off, or it is not on a creature', () => {
		const actor = makeActor();
		makeRule(['defend'], itemOn(actor), { passes: false }).afterPrepareData();
		makeRule([], itemOn(actor)).afterPrepareData();
		const off = makeRule(['defend'], itemOn(actor));
		off.disabled = true;
		off.afterPrepareData();
		makeRule(['defend'], itemOn(null)).afterPrepareData();
		expect(actor.system.cannotUse).toBeUndefined();
	});

	it('offers the four reactions as its tags', () => {
		const field = CannotUseRule.defineSchema().actions as unknown as {
			element: { choices: () => Record<string, string> };
		};
		expect(Object.keys(field.element.choices())).toEqual([
			'defend',
			'interpose',
			'opportunityAttack',
			'help',
		]);
	});
});
