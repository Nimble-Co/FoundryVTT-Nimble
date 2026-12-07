import { describe, expect, it } from 'vitest';
import { taggedCreature as creature } from '../../../../tests/fixtures/conditionCreature.js';
import { attackConditionLines, conditionDelivery } from '../attackConditionLines.js';

const untypedAttack = {
	targets: { attackType: '' },
	effects: [{ type: 'damage', canCrit: true, canMiss: true }],
};

const proneLines = (roller: ReturnType<typeof creature>, type: string) =>
	attackConditionLines(roller, untypedAttack, creature('Kael', ['prone']), { type }).map(
		(line) => `${line.step}:${line.on}`,
	);

describe('attackConditionLines', () => {
	it('gives a monster attack with no attack type the melee Prone step', () => {
		const goblin = creature('Goblin', [], { type: 'npc' });
		expect(proneLines(goblin, 'monsterFeature')).toEqual(['1:true']);
	});

	it('gives a hero attack with a monster ability and no attack type the melee Prone step', () => {
		const hero = creature('Ayla', [], { type: 'character' });
		expect(proneLines(hero, 'monsterFeature')).toEqual(['1:true']);
	});

	it('lets the roller pick for a hero attack with no attack type', () => {
		const hero = creature('Ayla', [], { type: 'character' });
		expect(proneLines(hero, 'feature')).toEqual(['1:false', '-1:false']);
	});
});

describe('conditionDelivery', () => {
	it('reads a spell Range or Reach property before the hero default', () => {
		const hero = { type: 'character' };
		const spell = { type: 'spell' };
		expect(conditionDelivery(untypedAttack, ['range'], hero, spell)).toBe('ranged');
		expect(conditionDelivery(untypedAttack, ['reach'], hero, spell)).toBe('melee');
		expect(conditionDelivery(untypedAttack, ['range', 'reach'], hero, spell)).toBeNull();
	});

	it('makes a monster attack with no attack type melee', () => {
		const ranged = { targets: { attackType: 'range' } };
		const ability = { type: 'monsterFeature' };
		expect(conditionDelivery(untypedAttack, [], { type: 'minion' }, ability)).toBe('melee');
		expect(conditionDelivery(ranged, [], { type: 'minion' }, ability)).toBe('ranged');
	});
});
