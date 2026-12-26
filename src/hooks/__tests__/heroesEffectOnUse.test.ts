import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SYSTEM_ID } from '#system';
import type { ApplyEffectNode } from '#types/effectTree.js';
import { applySelfEffectsOnUse } from '../selfEffectsOnUse.js';

const songEffect = {
	name: 'Song of Rest',
	toObject: () => ({
		_id: 'song',
		name: 'Song of Rest',
		system: {
			lastsUntil: [{ kind: 'event', who: 'holder', event: 'rest' }],
			rules: [{ id: 'bonus', type: 'fieldRestBonus', label: 'Song of Rest', value: '@will' }],
		},
	}),
};

function creature(name: string, fields: Record<string, unknown> = {}) {
	return {
		uuid: `Actor.${name}`,
		name,
		type: 'character',
		hasPlayerOwner: true,
		isOwner: false,
		effects: [],
		getRollData: () => ({ will: 3 }),
		update: vi.fn(),
		...fields,
	};
}

const lia = creature('Lia', { isOwner: true });
const brann = creature('Brann');
const goblin = creature('Goblin', { type: 'npc', hasPlayerOwner: false });
const stash = creature('Stash', { hasPlayerOwner: false });

const songItem = {
	uuid: 'Actor.Lia.Item.song',
	name: 'Song of Rest',
	actor: lia,
	effects: { get: (id: string) => (id === 'song' ? songEffect : undefined) },
};

function heroesStep(fields: Partial<ApplyEffectNode> = {}): ApplyEffectNode {
	return {
		id: 'step',
		type: 'applyEffect',
		effectId: 'song',
		recipient: 'heroes',
		parentContext: null,
		parentNode: null,
		...fields,
	};
}

function useCard(step = heroesStep()) {
	const card = {
		id: 'card',
		flags: { [SYSTEM_ID]: { itemUuid: songItem.uuid } } as Record<string, unknown>,
		system: { activation: { effects: [step] }, targets: [] },
		update: vi.fn(async (changes: Record<string, unknown>) => {
			for (const [path, value] of Object.entries(changes)) {
				foundry.utils.setProperty(card, path, value);
			}
		}),
	};
	return card;
}

const createEffect = vi.fn();
const gmQuery = vi.fn();
let previousActiveEffect: unknown;

beforeEach(() => {
	createEffect.mockReset().mockImplementation(async (_data, { parent }) => ({
		id: 'new',
		uuid: `${parent.uuid}.ActiveEffect.new`,
	}));
	gmQuery.mockReset().mockImplementation(async (_name, { targetUuid }) => ({
		effectUuid: `${targetUuid}.ActiveEffect.new`,
		actorName: 'Brann',
	}));
	vi.stubGlobal('Roll', {
		replaceFormulaData: (formula: string, data: Record<string, unknown>) =>
			formula.replace(/@(\w+)/g, (_match, key: string) => String(data[key] ?? 0)),
	});
	vi.stubGlobal('fromUuidSync', (uuid: string) => (uuid === songItem.uuid ? songItem : null));
	vi.stubGlobal('fromUuid', async (uuid: string) => (uuid === songItem.uuid ? songItem : { uuid }));
	vi.stubGlobal('game', {
		...game,
		actors: [lia, brann, goblin, stash],
		users: { activeGM: { query: gmQuery } },
	});
	previousActiveEffect = CONFIG.ActiveEffect;
	(CONFIG as unknown as { ActiveEffect: object }).ActiveEffect = {
		documentClass: { create: createEffect, deleteDocuments: vi.fn() },
	};
});

afterEach(() => {
	(CONFIG as unknown as { ActiveEffect: unknown }).ActiveEffect = previousActiveEffect;
	vi.unstubAllGlobals();
});

describe('an Apply Effect step for every hero a player owns', () => {
	it('goes on each hero a player owns when the item is used, with no targets', async () => {
		const card = useCard();

		await applySelfEffectsOnUse(card);

		expect(createEffect).toHaveBeenCalledOnce();
		const [data, { parent }] = createEffect.mock.calls[0];
		expect(parent).toBe(lia);
		expect(data.system.rules[0].value).toBe('3');
		expect(gmQuery).toHaveBeenCalledWith(`${SYSTEM_ID}.applyEffect`, {
			targetUuid: 'Actor.Brann',
			payload: expect.objectContaining({
				data: expect.objectContaining({
					system: expect.objectContaining({ rules: [expect.objectContaining({ value: '3' })] }),
				}),
			}),
		});
		const record = (card.flags[SYSTEM_ID] as { appliedEffects: Record<string, unknown[]> })
			.appliedEffects.step;
		expect(record.map((entry) => (entry as { actorName: string }).actorName)).toEqual([
			'Lia',
			'Brann',
		]);
	});

	it('goes on the user too when no player owns the user', async () => {
		const npcSinger = creature('Singer', { isOwner: true, hasPlayerOwner: false });
		vi.stubGlobal('game', { ...game, actors: [npcSinger, brann], users: game.users });
		const card = useCard();
		Object.assign(songItem, { actor: npcSinger });

		try {
			await applySelfEffectsOnUse(card);
		} finally {
			Object.assign(songItem, { actor: lia });
		}

		expect(createEffect.mock.calls.map(([, { parent }]) => parent.name)).toEqual(['Singer']);
		expect(gmQuery).toHaveBeenCalledOnce();
	});

	it('waits for the button when it is set to apply on a click', async () => {
		await applySelfEffectsOnUse(useCard(heroesStep({ waitsForClick: true })));

		expect(createEffect).not.toHaveBeenCalled();
		expect(gmQuery).not.toHaveBeenCalled();
	});
});
