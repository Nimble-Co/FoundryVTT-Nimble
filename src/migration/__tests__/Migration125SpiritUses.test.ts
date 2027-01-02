import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { Migration125SpiritUses } from '../migrations/Migration125SpiritUses.js';

describe('configurable spirit uses', () => {
	it('upgrades only the matching copies once, preserving custom rolls', async () => {
		const migration = new Migration125SpiritUses();
		const rule = {
			type: 'summon',
			identifier: 'lifebinding-spirit',
			endConditions: [{ event: 'rest' }],
		};
		const scaling = { mode: 'upcast', deltas: [{ operation: 'increaseDieSize', maxDieFaces: 8 }] };
		const spell = { name: 'Lifebinding Spirit', type: 'spell', system: { rules: [rule], scaling } };
		const heal = { type: 'healing', formula: '3d8' };
		const feature = {
			name: spell.name,
			type: 'feature',
			system: {
				rules: [{ type: 'needsSummon', summonIdentifier: rule.identifier }],
				activation: { effects: [heal] },
			},
		};
		for (const item of [spell, feature, spell, feature]) await migration.updateItem(item);
		expect(heal).toMatchObject({
			formula: '3d8',
			usePool: { source: 'summon', identifier: 'heals' },
		});
		expect(rule).toMatchObject({
			usePools: [{ unit: 'heal', dismissWhenEmpty: true }],
			endConditions: [{ event: 'safeRest' }],
		});
		expect(scaling.deltas).toEqual([
			{ operation: 'increaseDieSize', maxDieFaces: 8 },
			{ operation: 'addUses', poolIdentifier: 'heals', value: 1 },
		]);
	});
	it('preserves the remaining allowance and updates the active lifetime', async () => {
		const cast = {
			summonIdentifier: 'lifebinding-spirit',
			lifetimeEffectId: 'active',
			heals: { remaining: 1, max: 3 },
		};
		const effects = [{ _id: 'active', system: { lastsUntil: [{ event: 'rest' }] } }];
		await new Migration125SpiritUses().updateActor({
			effects,
			flags: { [SYSTEM_ID]: { activeSummons: [cast] } },
		});
		expect(cast).toMatchObject({ usePools: [{ identifier: 'heals', remaining: 1, max: 3 }] });
		expect(effects[0].system.lastsUntil[0].event).toBe('safeRest');
	});
});
