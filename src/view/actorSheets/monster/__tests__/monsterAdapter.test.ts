import { describe, expect, it, vi } from 'vitest';
import { type MonsterDocument, monsterActorLike } from '../monsterAdapter.ts';

function monsterDocument(
	system: Record<string, unknown>,
	parts: Record<string, unknown> = {},
): MonsterDocument {
	const source = {
		id: 'ogre000000000001',
		name: 'Ogre',
		img: 'ogre.webp',
		type: 'npc',
		system: {
			savingThrows: {},
			attributes: { hp: { value: 30, max: 30, temp: 0 }, movement: { walk: 6 } },
			details: { level: '3' },
			...system,
		},
		flags: {},
		items: [],
		effects: [],
		_source: { name: 'Ogre' },
		...parts,
	};
	return { reactive: source, allApplicableEffects: () => [] } as unknown as MonsterDocument;
}

describe('monsterActorLike', () => {
	it('reads the armor from system.attributes.armor, not system.armor', () => {
		const monster = monsterDocument({
			armor: 'none',
			attributes: { hp: { value: 30, max: 30, temp: 0 }, armor: 'heavy', movement: {} },
		});

		expect(monsterActorLike(monster).system.attributes.armor).toBe('heavy');
	});

	it('reads the current form, and the stored name next to the one it shows', () => {
		const form = { creature: { uuid: 'Actor.owl', name: 'Owl' } };
		const effects = [{ id: 'form', active: true, system: { form } }];
		const owl = monsterActorLike(monsterDocument({}, { name: 'Ogre (Owl)', effects }));

		expect(owl).toMatchObject({ name: 'Ogre (Owl)', ownName: 'Ogre' });
		expect(owl.form?.name).toBe('Owl');
		expect(monsterActorLike(monsterDocument({})).form).toBeNull();
	});

	it('leaves out a form whose effect is off, because it goes at once', () => {
		vi.stubGlobal('fromUuidSync', () => null);
		const effect = (id: string, changes: object) => ({
			id,
			name: id,
			img: '',
			statuses: new Set(),
			origin: null,
			parent: { documentName: 'Actor' },
			duration: {},
			getFlag: () => undefined,
			active: false,
			_source: {},
			...changes,
		});
		const form = { creature: { uuid: 'Actor.owl', name: 'Owl' } };
		const applied = [
			effect('Owl form', { disabled: true, system: { form } }),
			effect('Shield', { disabled: true, system: {} }),
		];
		const monster = { ...monsterDocument({}), allApplicableEffects: () => applied };

		expect(monsterActorLike(monster as never).effects.map(({ name }) => name)).toEqual(['Shield']);
		vi.unstubAllGlobals();
	});

	it.each([
		['an owner', { isOwner: true }, true],
		['someone who can only look', { isOwner: false }, false],
		['an owner, in a compendium', { isOwner: true, pack: 'world.monsters' }, false],
	])('lets %s end the form: %o gives %s', (_who, access, canEnd) => {
		const form = { creature: { uuid: 'Actor.owl', name: 'Owl' } };
		const effects = [{ id: 'form', active: true, system: { form } }];

		expect(monsterActorLike(monsterDocument({}, { effects, ...access })).form).toMatchObject({
			canEnd,
		});
	});

	it('gives no armor when the monster has none', () => {
		expect(monsterActorLike(monsterDocument({})).system.attributes.armor).toBe('none');
	});
});
