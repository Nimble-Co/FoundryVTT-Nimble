import { afterEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import { appliedEffects, recordAppliedEffects } from '#utils/chat/applyEffectFromCard.js';
import { addCardEvents } from '#utils/chat/cardEvents.js';
import { endConditionsFromCard, endedConditions } from '#utils/chat/endConditionsFromCard.js';
import { appliedWounds, giveWoundsOnCard } from '#utils/chat/woundFromCard.js';
import { type InlineUseFixture, inlineUseFixture } from '../../../../tests/fixtures/inlineUse.js';

const source = {
	type: 'feature',
	author: 'gm',
	system: { actorName: 'Tessa', targets: ['Scene.s.Token.goblin'], activation: { effects: [] } },
	flags: { [SYSTEM_ID]: { itemUuid: 'Actor.hero.Item.spell' } },
};

let fixture: InlineUseFixture;

afterEach(() => fixture?.restore());

describe('the steps of an Inline Use', () => {
	it('record who took an effect in the use, on its host card', async () => {
		fixture = inlineUseFixture(source);
		const taken = { actorUuid: 'Actor.goblin', actorName: 'Goblin', effectIds: ['e1'] };

		await recordAppliedEffects(fixture.use, 'node1', [taken as never]);

		expect(fixture.stored().flags[SYSTEM_ID].appliedEffects.node1).toHaveLength(1);
		expect(appliedEffects(fixture.use, 'node1')).toHaveLength(1);
		expect(fixture.host.flags[SYSTEM_ID]).not.toHaveProperty('appliedEffects');
	});

	it('record the Wounds they gave in the use', async () => {
		fixture = inlineUseFixture(source);
		const goblin = { uuid: 'Actor.goblin', name: 'Goblin' };

		await giveWoundsOnCard(fixture.use, 'wound1', [goblin as never], 1, null);

		expect(appliedWounds(fixture.use, 'wound1')).toEqual({
			Actor_goblin: expect.objectContaining({ actorName: 'Goblin' }),
		});
	});

	it('record what End Conditions ended in the use', async () => {
		fixture = inlineUseFixture(source);
		const goblin = { uuid: 'Actor.goblin', name: 'Goblin', effects: [] };
		vi.stubGlobal('fromUuidSync', (uuid: string) =>
			uuid === 'Scene.s.Token.goblin' ? { actor: goblin } : null,
		);
		const node = {
			id: 'end1',
			type: 'endConditions',
			recipient: 'targets',
			conditions: ['prone'],
			parentNode: null,
			parentContext: null,
		};
		try {
			await endConditionsFromCard(fixture.use, node as never);
		} finally {
			vi.unstubAllGlobals();
		}

		expect(endedConditions(fixture.use, 'end1')).toEqual({
			Actor_goblin: { actorName: 'Goblin', ended: [] },
		});
	});

	it('set and take away a flag of the use', async () => {
		fixture = inlineUseFixture(source);

		await fixture.use.setFlag(SYSTEM_ID, 'attackMissed', true);
		expect(fixture.use.getFlag(SYSTEM_ID, 'attackMissed')).toBe(true);

		await fixture.use.unsetFlag(SYSTEM_ID, 'attackMissed');
		expect(fixture.use.getFlag(SYSTEM_ID, 'attackMissed')).toBeUndefined();
		expect(fixture.stored().flags[SYSTEM_ID].itemUuid).toBe('Actor.hero.Item.spell');
	});

	it('put their lines on the host card', async () => {
		fixture = inlineUseFixture(source);
		const previous = game.user?.isActiveGM;
		(game.user as { isActiveGM?: boolean }).isActiveGM = true;
		const line = { id: 'line1', kind: 'poolGain', text: { key: 'x' }, at: 1 } as never;
		try {
			expect(await addCardEvents(fixture.use, [line])).toBe(true);
		} finally {
			(game.user as { isActiveGM?: boolean }).isActiveGM = previous;
		}

		const writes = fixture.host.update.mock.calls.map(([changes]) => changes);
		expect(writes).toContainEqual({ [`flags.${SYSTEM_ID}.events`]: [line] });
	});
});
