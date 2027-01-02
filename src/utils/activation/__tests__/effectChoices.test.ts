import { describe, expect, it } from 'vitest';
import type { EffectNode } from '#types/effectTree.js';
import { keepChosenEffect, rootEffectChoices } from '../effectChoices.js';

const attack = {
	id: 'attack',
	type: 'damage',
	damageType: 'radiant',
	formula: '1d6+WIL',
	canCrit: true,
	canMiss: true,
	parentNode: null,
	parentContext: null,
};

const heal = {
	id: 'heal',
	type: 'healing',
	healingType: 'healing',
	formula: '1d6+WIL',
	parentNode: null,
	parentContext: null,
};

function nodes(...list: unknown[]): EffectNode[] {
	return list as EffectNode[];
}

describe('rootEffectChoices', () => {
	it('names a damage root by its formula and its damage type', () => {
		expect(rootEffectChoices(nodes(attack))).toEqual([
			{ id: 'attack', label: 'Attack: 1d6+WIL Radiant' },
		]);
	});

	it('names a damage root with no type by its formula alone', () => {
		expect(rootEffectChoices(nodes({ ...attack, damageType: '' }))[0].label).toBe(
			'Attack: 1d6+WIL',
		);
	});

	it('names a healing root, and a temp healing root as temporary HP', () => {
		const temp = { ...heal, id: 'temp', healingType: 'tempHealing', formula: '5' };

		expect(rootEffectChoices(nodes(heal, temp))).toEqual([
			{ id: 'heal', label: 'Heal: 1d6+WIL' },
			{ id: 'temp', label: 'Temporary HP: 5' },
		]);
	});

	it('names another kind of root by its step kind, with its text when it has one', () => {
		const move = { id: 'move', type: 'move', kind: 'teleport', parentNode: null };
		const note = { id: 'note', type: 'note', text: 'Pick a direction', parentNode: null };

		expect(rootEffectChoices(nodes(move, note)).map((choice) => choice.label)).toEqual([
			'Move',
			'Note: Pick a direction',
		]);
	});

	it('shows the formula with the roll data filled in', () => {
		const [choice] = rootEffectChoices(nodes({ ...heal, formula: '1d6+@will' }), {
			will: 2,
			abilities: { will: { mod: 2 } },
		});

		expect(choice.label).toBe('Heal: 1d6+2');
	});

	it('leaves a token alone that the roll data does not have', () => {
		const [choice] = rootEffectChoices(nodes({ ...heal, formula: '1d6+@key' }), { will: 2 });

		expect(choice.label).toBe('Heal: 1d6+@key');
	});

	it('leaves out a step that hangs under another one', () => {
		const outcome = { id: 'outcome', type: 'damageOutcome', parentNode: 'attack' };

		expect(rootEffectChoices(nodes(attack, outcome, heal)).map((choice) => choice.id)).toEqual([
			'attack',
			'heal',
		]);
	});
});

describe('keepChosenEffect', () => {
	it('keeps the chosen root and drops the other one', () => {
		expect(keepChosenEffect(nodes(attack, heal), 'heal')).toEqual([heal]);
	});

	it('keeps the whole subtree of the chosen root', () => {
		const outcome = { id: 'outcome', type: 'damageOutcome', parentNode: 'attack' };
		const applied = { id: 'applied', type: 'applyEffect', parentNode: 'outcome' };
		const healSide = { id: 'healSide', type: 'applyEffect', parentNode: 'heal' };

		expect(keepChosenEffect(nodes(attack, outcome, applied, heal, healSide), 'attack')).toEqual([
			attack,
			outcome,
			applied,
		]);
	});

	it('keeps the children a nested root holds inside itself', () => {
		const nested = { ...attack, on: { hit: [{ id: 'outcome', type: 'damageOutcome' }] } };

		expect(keepChosenEffect(nodes(nested, heal), 'attack')).toEqual([nested]);
	});

	it('keeps the tree whole when the id names no root', () => {
		const effects = nodes(attack, heal);

		expect(keepChosenEffect(effects, 'nothing')).toEqual(effects);
	});
});
