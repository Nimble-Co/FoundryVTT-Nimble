import { describe, expect, it } from 'vitest';
import type { UseOption, UseOptionGroup } from '#types/useOption.d.ts';
import { settleChosenUseOptions } from '../spellUseOptions.js';

function spendOption(key: string, more: Partial<UseOption> = {}): UseOption {
	return {
		key,
		name: key,
		cost: { kind: 'mana', amount: 0, spend: { mode: 'fixed' }, beyond: 'notAllowed' },
		chargePoolIdentifier: '',
		actionCostChange: null,
		rangePerMana: 0,
		cardNote: '',
		damageTypes: [],
		manaChange: null,
		freeCopy: false,
		replacesSpellCost: true,
		manaSet: null,
		effect: null,
		used: false,
		casterTarget: 'none',
		...more,
	};
}

function spendGroup(...options: UseOption[]): UseOptionGroup[] {
	return [
		{ key: 'spend', label: 'Spend', used: false, refillsEachTurn: false, spend: true, options },
	];
}

describe('the caster in the targets', () => {
	it('is the choice of the option the player chose', async () => {
		const groups = spendGroup(
			spendOption('burn', { casterTarget: 'advantage' }),
			spendOption('other'),
		);

		expect((await settleChosenUseOptions(null, groups, [{ key: 'burn' }]))?.casterTarget).toBe(
			'advantage',
		);
		expect((await settleChosenUseOptions(null, groups, [{ key: 'other' }]))?.casterTarget).toBe(
			'none',
		);
		expect((await settleChosenUseOptions(null, groups, []))?.casterTarget).toBe('none');
	});
});
