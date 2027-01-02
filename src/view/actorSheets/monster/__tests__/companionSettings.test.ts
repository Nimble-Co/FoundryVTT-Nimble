import { describe, expect, it } from 'vitest';
import {
	goblin,
	monsterContext,
} from '../../../../../tests/fixtures/actorSheets/monsterFixtures.ts';
import { monsterSettingsTab } from '../monsterSettingsTab.ts';
import type { MonsterActorLike } from '../monsterSource.ts';

const SET = 'NIMBLE.actorSheet.monster.settings';

const grace = (): MonsterActorLike => {
	const actor = goblin();
	actor.name = 'Grace, Lightbearer';
	actor.type = 'companion';
	actor.system.details = {
		level: '3',
		creatureType: 'Human',
		isFlunky: false,
		kind: 'adventuringCompanion',
	};
	actor.system.attributes.hpPerLevel = 6;
	actor.system.attributes.wounds = { value: 0, max: 5 };
	return actor;
};

const settingsOf = (actor: MonsterActorLike, groupId: string) =>
	monsterSettingsTab(actor, monsterContext()).groups.find((group) => group.id === groupId);

describe('companion settings', () => {
	it('gives a companion its own group', () => {
		const group = settingsOf(grace(), 'companion');

		expect(group?.label).toBe(`${SET}.groups.companion`);
		expect(group?.settings.map((setting) => setting.id)).toEqual([
			'companionKind',
			'hpPerLevel',
			'woundsMax',
		]);
	});

	it('shows no companion group on a monster that is not one', () => {
		expect(settingsOf(goblin(), 'companion')).toBeUndefined();
	});

	it('edits the per-level hit points and the length of the Wounds track', () => {
		const settings = settingsOf(grace(), 'companion')?.settings ?? [];
		const hpPerLevel = settings.find((setting) => setting.id === 'hpPerLevel');
		const woundsMax = settings.find((setting) => setting.id === 'woundsMax');

		expect(hpPerLevel).toMatchObject({ kind: 'number', value: 6 });
		expect(woundsMax).toMatchObject({ kind: 'number', value: 5, min: 1 });
		expect(hpPerLevel?.kind === 'number' && hpPerLevel.intent(7)).toEqual({
			kind: 'setCompanionField',
			field: 'hpPerLevel',
			value: 7,
		});
		expect(woundsMax?.kind === 'number' && woundsMax.intent(4)).toEqual({
			kind: 'setCompanionField',
			field: 'woundsMax',
			value: 4,
		});
	});

	it('names how the companion joined', () => {
		const sidekick = grace();
		sidekick.system.details.kind = 'sidekick';
		const settings = settingsOf(sidekick, 'companion')?.settings ?? [];

		expect(settings[0]).toMatchObject({ kind: 'value', value: `${SET}.kinds.sidekick` });
	});
});
