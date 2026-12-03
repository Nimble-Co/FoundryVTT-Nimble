import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NimbleChatMessage } from '../chatMessage.js';

const TOKEN = 'Scene.scene.Token.token';
const EVERY_TYPE = ['acid', 'bludgeoning', 'cold', 'fire', 'piercing', 'slashing'];

function globals() {
	return globalThis as unknown as { fromUuidSync: ReturnType<typeof vi.fn> };
}

/** 2d4 (2 and 3) + 3 = 8. */
const roll = {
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

function damageTo(attributes: Record<string, unknown>, damageType: string) {
	globals().fromUuidSync.mockReturnValue({
		actor: { system: { attributes: { armor: 'none', ...attributes } } },
	});
	const card = new NimbleChatMessage({
		type: 'feature',
		system: {
			targets: [TOKEN],
			isCritical: false,
			isMiss: false,
			activation: {
				effects: [
					{
						id: 'gore',
						type: 'damage',
						damageType,
						formula: roll.formula,
						canCrit: false,
						canMiss: false,
						roll,
						parentNode: null,
						parentContext: null,
						on: {
							hit: [
								{ id: 'goreh', type: 'damageOutcome', parentNode: 'gore', parentContext: 'hit' },
							],
						},
					},
				],
			},
		},
	} as unknown as ChatMessage.CreateData);
	return card.getDamageBreakdownForTarget(TOKEN)?.total;
}

describe('damage with no type against a target with defenses to types', () => {
	beforeEach(() => {
		globals().fromUuidSync = vi.fn();
	});

	it('is not halved by resistance to every type', () => {
		expect(damageTo({ damageResistances: EVERY_TYPE }, '')).toBe(8);
	});

	it('is not stopped by immunity to every type', () => {
		expect(damageTo({ damageImmunities: EVERY_TYPE }, '')).toBe(8);
	});

	it('is not doubled by vulnerability to every type', () => {
		expect(damageTo({ damageVulnerabilities: EVERY_TYPE }, '')).toBe(8);
	});

	it('typed damage meets those defenses, as before', () => {
		expect(damageTo({ damageResistances: ['fire'] }, 'fire')).toBe(4);
		expect(damageTo({ damageImmunities: ['fire'] }, 'fire')).toBe(0);
		expect(damageTo({ damageVulnerabilities: ['fire'] }, 'fire')).toBe(16);
	});
});
