import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NimbleChatMessage } from '../chatMessage.js';

const TOKEN = 'Scene.scene.Token.token';

function globals() {
	return globalThis as unknown as { fromUuidSync: ReturnType<typeof vi.fn> };
}

/** 1d6 (a 6, then a 3 that the crit adds) + 4 = 13. */
function stingRoll(isCritical: boolean) {
	return {
		class: 'DamageRoll',
		formula: '1d6 + 4',
		total: isCritical ? 13 : 10,
		isCritical,
		terms: [
			{
				number: 1,
				faces: 6,
				results: isCritical
					? [
							{ result: 6, active: true, exploded: true },
							{ result: 3, active: true },
						]
					: [{ result: 6, active: true }],
			},
			{ operator: '+' },
			{ number: 4 },
		],
	};
}

/** The second part, which cannot crit: 2d4 (2 and 3) + 3 = 8. */
function acidRoll() {
	return {
		class: 'DamageRoll',
		formula: '2d4 + 3',
		total: 8,
		isCritical: false,
		terms: [
			{
				number: 2,
				faces: 4,
				results: [
					{ result: 2, active: true },
					{ result: 3, active: true },
				],
			},
			{ operator: '+' },
			{ number: 3 },
		],
	};
}

const part = (id: string, damageType: string, roll: object, canCrit: boolean) => ({
	id,
	type: 'damage',
	damageType,
	formula: (roll as { formula: string }).formula,
	canCrit,
	canMiss: canCrit,
	roll,
	parentNode: null,
	parentContext: null,
	on: { hit: [{ id: `${id}-hit`, type: 'damageOutcome', parentNode: id, parentContext: 'hit' }] },
});

function twoPartCard(isCritical: boolean) {
	return new NimbleChatMessage({
		type: 'feature',
		system: {
			targets: [TOKEN],
			isCritical,
			isMiss: false,
			activation: {
				effects: [
					part('sting', 'piercing', stingRoll(isCritical), true),
					part('acid', 'acid', acidRoll(), false),
				],
			},
		},
	} as unknown as ChatMessage.CreateData);
}

function partsAgainst(armor: 'medium' | 'heavy', isCritical: boolean) {
	globals().fromUuidSync.mockReturnValue({ actor: { system: { attributes: { armor } } } });
	const breakdown = twoPartCard(isCritical).getDamageBreakdownForTarget(TOKEN);
	return breakdown?.components.map((component) => component.adjustedDamage);
}

describe('a crit with two damage parts against monster armor', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
	});

	it('ignores Medium armor on both parts', () => {
		expect(partsAgainst('medium', true)).toEqual([13, 8]);
	});

	it('ignores Heavy armor on both parts', () => {
		expect(partsAgainst('heavy', true)).toEqual([13, 8]);
	});

	it('without a crit, armor still takes the modifiers of both parts, as before', () => {
		expect(partsAgainst('medium', false)).toEqual([6, 5]);
		// ceil(6 / 2) and ceil(5 / 2).
		expect(partsAgainst('heavy', false)).toEqual([3, 3]);
	});
});
