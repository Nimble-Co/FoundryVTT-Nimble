import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { rollOtherWeapon } from '../dualWieldAttack.js';

const unidentifiedWeapon = (uuid: string, name: string, unidentifiedName: string) => ({
	uuid,
	name,
	type: 'object',
	identifier: uuid,
	system: {
		identified: false,
		unidentifiedName,
		activation: { effects: [{ type: 'damage', formula: '1d6', damageType: 'slashing' }] },
	},
});

describe('rollOtherWeapon', () => {
	it('keeps the unidentified names of unidentified weapons for the card', async () => {
		onTestFinished(() => void vi.unstubAllGlobals());
		vi.stubGlobal('fromUuidSync', () =>
			unidentifiedWeapon('Item.axe', 'Flametongue Axe', 'Old Axe'),
		);
		class DamageRollClass {
			constructor(
				readonly formula: string,
				readonly data: unknown,
				readonly options: unknown,
			) {}
			async evaluate() {
				return this;
			}
			toJSON() {
				return this;
			}
		}
		const first = new DamageRollClass('1d8', {}, {});

		const keep = await rollOtherWeapon({
			actor: null,
			item: unidentifiedWeapon('Item.sword', 'Frost Longsword', 'Old Sword'),
			DamageRollClass,
			first,
			firstFormula: '1d8',
			firstOptions: {},
			choice: { otherItemUuid: 'Item.axe', extraDieOn: 'activated' },
			context: { rollData: {}, rollMode: 0, damageType: 'slashing' },
		} as never);

		expect(keep?.pendingKeep).toMatchObject({
			old: { label: 'Old Sword' },
			new: { label: 'Old Axe' },
		});
	});
});
