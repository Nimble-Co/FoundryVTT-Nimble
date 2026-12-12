import { describe, expect, it } from 'vitest';
import { Predicate } from '../../../etc/Predicate.js';
import { InitiativeHitDiceRule } from '../initiativeHitDice.js';

const classItem = (identifier: string, hitDieSize: number) => ({
	type: 'class',
	identifier,
	system: { hitDieSize },
});

function make(
	featureClass: string,
	{
		classes = [classItem('zephyr', 8)],
		hitDiceSizeBonus = 0,
		tags = [],
		isEmbedded = true,
		...data
	}: Record<string, any> = {},
) {
	const actor = {
		type: 'character',
		items: classes,
		system: { attributes: { hitDiceSizeBonus } },
		getDomain: () => new Set<string>(tags),
	};
	const parent = {
		isEmbedded,
		getDomain: () => new Set<string>(),
		name: 'Enduring Soul',
		uuid: 'Item.f',
		system: { class: featureClass },
		actor,
	};
	const rule = new InitiativeHitDiceRule(
		{ type: 'initiativeHitDice' } as never,
		{ parent, strict: false } as never,
	);
	Object.assign(rule, { predicate: new Predicate({}), label: 'Enduring Soul', ...data });
	Object.defineProperty(rule, 'parent', { get: () => parent, configurable: true });
	Object.defineProperty(rule, 'actor', { get: () => actor, configurable: true });
	return rule;
}

describe('Initiative Hit Dice rule', () => {
	it('gives Hit Dice of the size of the class that has the feature', () => {
		const rule = make('zephyr', { classes: [classItem('berserker', 12), classItem('zephyr', 8)] });

		expect(rule.initiativeHitDiceSpec).toEqual({ feature: 'Enduring Soul', dieSize: 8 });
	});

	it('uses the size after a size bonus', () => {
		expect(make('zephyr', { hitDiceSizeBonus: 1 }).initiativeHitDiceSpec?.dieSize).toBe(10);
	});

	it('never goes below a d4 with a negative size bonus', () => {
		const rule = make('mage', { classes: [classItem('mage', 4)], hitDiceSizeBonus: -1 });

		expect(rule.initiativeHitDiceSpec?.dieSize).toBe(4);
	});

	it('uses the largest class die when the feature names no class the hero has', () => {
		const rule = make('', { classes: [classItem('mage', 6), classItem('berserker', 12)] });

		expect(rule.initiativeHitDiceSpec?.dieSize).toBe(12);
	});

	it('gives nothing with no class', () => {
		expect(make('zephyr', { classes: [] }).initiativeHitDiceSpec).toBeNull();
	});

	it('gives nothing while its condition fails, while disabled, or off an actor', () => {
		const raging = new Predicate({ self: 'raging' });

		expect(make('zephyr', { predicate: raging }).initiativeHitDiceSpec).toBeNull();
		expect(
			make('zephyr', { predicate: raging, tags: ['self:raging'] }).initiativeHitDiceSpec?.dieSize,
		).toBe(8);
		expect(make('zephyr', { disabled: true }).initiativeHitDiceSpec).toBeNull();
		expect(make('zephyr', { isEmbedded: false }).initiativeHitDiceSpec).toBeNull();
	});
});
