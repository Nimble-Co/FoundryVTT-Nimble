import { expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { Migration126GreaterShadow } from '../migrations/Migration126GreaterShadow.js';

it('adds the death summon to existing Greater Shadow spells and keeps custom rules', async () => {
	const migration = new Migration126GreaterShadow();
	const rule = { type: 'summon', identifier: 'greater-shadow' };
	const spell = { name: 'Greater Shadow', type: 'spell', system: { rules: [rule] } };
	await migration.updateItem(spell);
	expect(spell.system).toMatchObject({ scaling: { mode: 'upcast' } });
	expect(rule).toMatchObject({
		deathSummonUuid: `Compendium.${SYSTEM_ID}.nimble-spells.Item.ho2KADcmQWWTeYR0`,
		deathSummonCount: '5 + @upcastSteps',
		deathSummonRange: 8,
		attackDicePerUpcast: 1,
	});
	const custom = {
		...rule,
		deathSummonUuid: 'Item.myMinions',
		deathSummonRange: 3,
		attackDicePerUpcast: 0,
	};
	await migration.updateItem({ ...spell, system: { rules: [custom] } });
	expect(custom).toMatchObject({
		deathSummonUuid: 'Item.myMinions',
		deathSummonRange: 3,
		attackDicePerUpcast: 0,
	});
});
