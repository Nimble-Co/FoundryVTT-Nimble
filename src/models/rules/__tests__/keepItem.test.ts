import { describe, expect, it } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { KeepItemRule } from '../keepItem.js';

const ITEM = 'Compendium.nimble.nimble-class-features.Item.empowered';

function keepRule({
	tags = [] as string[],
	predicate = { $and: ['feature:face-me'] } as Record<string, unknown>,
	uuid = ITEM,
} = {}) {
	const actor = { system: {}, getDomain: () => new Set<string>(tags) };
	const item = {
		type: 'feature',
		system: {},
		isEmbedded: true,
		actor,
		name: 'Source',
		uuid: 'Actor.hero.Item.source',
		getDomain: () => new Set<string>(),
	};
	const rule = new KeepItemRule({ type: 'keepItem', id: 'keep', uuid, predicate } as never, {
		parent: item as never,
		strict: false,
	});
	Object.assign(rule, { uuid });
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => new Predicate(predicate as never),
		configurable: true,
	});
	return rule;
}

describe('KeepItemRule', () => {
	it('keeps its item while the hero meets the predicate', () => {
		expect(keepRule({ tags: ['feature:face-me'] }).keepsNow).toBe(true);
	});

	it('keeps nothing while the hero does not meet the predicate', () => {
		expect(keepRule({ tags: ['feature:hold-the-line'] }).keepsNow).toBe(false);
	});

	it('keeps nothing without an item to keep', () => {
		expect(keepRule({ tags: ['feature:face-me'], uuid: '' }).keepsNow).toBe(false);
	});
});
