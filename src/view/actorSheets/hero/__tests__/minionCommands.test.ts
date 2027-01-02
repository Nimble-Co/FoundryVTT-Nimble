import { afterEach, expect, it, vi } from 'vitest';
import { groupMinionAttacks } from '../groupMinionAttacks.ts';
import { minionCommands } from '../minionCommands.ts';

afterEach(() => vi.unstubAllGlobals());

function assignments(...targets: string[]) {
	return targets.map((targetId, index) => ({ tokenId: String(index), targetId, sacrifice: false }));
}

it('groups a split command by target, including nonconsecutive attackers', () => {
	const groups = groupMinionAttacks(assignments('a', 'b', 'c', 'b', 'a', 'c'), '1d12');
	expect(
		groups.map((group) => [
			group.targetId,
			group.formula,
			group.members.map((entry) => entry.tokenId),
		]),
	).toEqual([
		['a', '2d12', ['0', '4']],
		['b', '2d12', ['1', '3']],
		['c', '2d12', ['2', '5']],
	]);
	expect(
		groupMinionAttacks(assignments('a', 'b', 'c'), '1d12').map((group) => group.formula),
	).toEqual(['1d12', '1d12', '1d12']);
	expect(groupMinionAttacks(assignments('a'), '1d12')[0].formula).toBe('1d12');
	expect(groupMinionAttacks(assignments('a', 'a'), '2d6')[0].formula).toBe('4d6');
});

it('applies the owner’s rules only to matching, placed attackers and keeps sacrifices separate', () => {
	const token = {
		actor: {
			type: 'minion',
			name: 'Wolf',
			system: { attributes: { hp: { value: 1 }, movement: { walk: 6 } } },
			items: [
				{
					id: 'bite',
					type: 'monsterFeature',
					name: 'Bite',
					system: {
						subtype: 'action',
						activation: {
							targets: { distance: 1 },
							effects: [{ type: 'damage', formula: '1d12' }],
						},
					},
				},
			],
		},
	};
	vi.stubGlobal('canvas', {
		scene: {
			id: 'here',
			tokens: new Map([
				['a', token],
				['b', token],
				['c', token],
			]),
		},
	});
	const casts = ['pack', 'flock', 'pack', 'pack'].map((summonIdentifier, index) => ({
		id: String(index),
		summonIdentifier,
		sceneId: 'here',
		tokenIds: index === 3 ? [] : ['abc'[index]],
		command: { commandCost: 1, commandsPerTurn: 1, turnTiming: 'summonerTurn' },
	}));
	const actor = {
		getFlag: (_scope: string, key: string) => (key === 'activeSummons' ? casts : undefined),
		system: {
			summonCommandModifiers: [
				{ summonIdentifier: 'pack', dieFaces: 10, reachBonus: 4 },
				{ summonIdentifier: 'pack', sacrificeLabel: 'Last bite', reachBonus: 0 },
				{ summonIdentifier: 'pack', summonOnMaxUuid: 'Item.wolves', reachBonus: 0 },
			],
		},
	};
	const [pack, flock] = minionCommands(actor as never);
	expect(pack.grouped).toBe(true);
	expect(pack).toMatchObject({
		reach: 5,
		formula: '1d10',
		sacrificeLabel: 'Last bite',
		summonOnMaxUuid: 'Item.wolves',
		cost: 1,
		limit: 1,
	});
	expect(pack.members.map((member) => member.tokenId)).toEqual(['a', 'c']);
	expect(flock).toMatchObject({ reach: 1, formula: '1d12' });
	expect(flock.sacrificeLabel).toBeUndefined();
	const choices = assignments('a', 'a');
	expect(groupMinionAttacks(choices, pack.formula)[0].formula).toBe('2d10');
	choices[0].sacrifice = true;
	expect(groupMinionAttacks(choices, pack.formula)[0].formula).toBe('1d10 + 10');
	choices[1].sacrifice = true;
	expect(groupMinionAttacks(choices, pack.formula)[0].formula).toBe('20');
	const modes = (commandMode: string, commandCost: number | null) => {
		for (const cast of casts) Object.assign(cast.command, { commandMode, commandCost });
		return minionCommands(actor as never).filter((command) => command.identifier === 'pack');
	};
	expect(modes('individual', 1).map((command) => command.members.length)).toEqual([1, 1]);
	expect(modes('group', null)).toMatchObject([{ grouped: true, cost: null, formula: '1d10' }]);
});
