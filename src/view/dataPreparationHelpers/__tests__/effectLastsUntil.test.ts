import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectLastsUntil, escapeOf, originName } from '../effectLastsUntil.js';

const zeroHp = {
	kind: 'event',
	boundary: null,
	clock: null,
	span: null,
	value: null,
	units: null,
	who: 'source',
	event: 'zeroHp',
	effectName: '',
};

const boss = { uuid: 'Actor.boss', name: 'Goblin Boss', documentName: 'Actor' };
const faceMe = {
	uuid: 'Actor.boss.Item.faceMe',
	name: 'Face Me!',
	documentName: 'Item',
	actor: boss,
};
const ring = {
	uuid: 'Actor.hero.Item.ring',
	name: 'Ring of Flight',
	documentName: 'Item',
	type: 'object',
	system: { identified: false, unidentifiedName: 'Plain Ring' },
};

beforeEach(() => {
	vi.stubGlobal(
		'fromUuidSync',
		vi.fn(
			(uuid: string) => [faceMe, boss, ring].find((document) => document.uuid === uuid) ?? null,
		),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('effectLastsUntil', () => {
	it('names the creature of the origin item for its holder', () => {
		const effect = { origin: faceMe.uuid, system: { lastsUntil: [zeroHp] } };

		expect(effectLastsUntil(effect, { uuid: 'Actor.hero' })).toBe(
			'Until Goblin Boss drops to 0 HP',
		);
		expect(originName(effect)).toBe('Face Me!');
	});

	describe('from an unidentified object', () => {
		const user = game.user as unknown as { isGM?: boolean };
		const effect = { origin: ring.uuid };

		afterEach(() => {
			delete user.isGM;
		});

		it('gives a player its unidentified name', () => {
			user.isGM = false;

			expect(originName(effect)).toBe('Plain Ring');
		});

		it('gives the GM its real name', () => {
			user.isGM = true;

			expect(originName(effect)).toBe('Ring of Flight');
		});
	});

	it('reads "you" when the holder is the source', () => {
		const effect = { origin: faceMe.uuid, system: { lastsUntil: [zeroHp] } };

		expect(effectLastsUntil(effect, boss)).toBe('Until you drop to 0 HP');
	});

	describe('with a used-up Held Roll rule', () => {
		const advance = {
			type: 'heldRoll',
			whichRoll: 'attacksOnHolder',
			usedUp: true,
			meleeOnly: true,
			fromSourceOnly: true,
		};

		it('reads the melee attack of the source against the holder first', () => {
			const effect = { origin: faceMe.uuid, system: { lastsUntil: [zeroHp], rules: [advance] } };

			expect(effectLastsUntil(effect, { uuid: 'Actor.hero' })).toBe(
				"Until Goblin Boss's next melee attack against you, or until Goblin Boss drops to 0 HP",
			);
		});

		it('reads the next attack against the holder when the holder is the source', () => {
			const effect = { origin: faceMe.uuid, system: { lastsUntil: [], rules: [advance] } };

			expect(effectLastsUntil(effect, boss)).toBe('Until the next melee attack against you');
		});

		it('reads no attack for a rule that is not used up', () => {
			const rule = { ...advance, usedUp: false };
			const effect = { origin: faceMe.uuid, system: { lastsUntil: [zeroHp], rules: [rule] } };

			expect(effectLastsUntil(effect, boss)).toBe('Until you drop to 0 HP');
		});
	});

	it('reads the core duration of an older effect, and an Escape with no moment', () => {
		expect(effectLastsUntil({ _source: { duration: { value: 3, units: 'rounds' } } }, null)).toBe(
			'For 3 rounds',
		);
		expect(effectLastsUntil({ system: { lastsUntil: [], escape: { dc: '13' } } }, null)).toBe(
			'Until you Escape',
		);
		expect(effectLastsUntil({}, null)).toBe('');
	});
});

describe('escapeOf', () => {
	const hero = { documentName: 'Actor', type: 'character', getRollData: () => ({}) };
	const grab = (fields: Record<string, unknown> = {}) => ({
		isOwner: true,
		origin: null,
		parent: hero,
		system: { escape: { dc: '13', saves: ['strength', 'dexterity'] } },
		...fields,
	});

	it('gives the owner the Escape DC of an effect on the actor', () => {
		expect(escapeOf(grab())).toEqual({ dc: 13 });
	});

	it('gives no Escape for an effect on an item, with no DC, or for a user who does not own it', () => {
		expect(escapeOf(grab({ parent: { documentName: 'Item' } }))).toBeNull();
		expect(
			escapeOf(
				grab({
					system: { escape: { dc: ' ', saves: ['strength', 'dexterity', 'intelligence', 'will'] } },
				}),
			),
		).toBeNull();
		expect(escapeOf(grab({ isOwner: false }))).toBeNull();
	});

	it('gives an Escape with no DC when No DC is on and the DC is blank', () => {
		expect(escapeOf(grab({ system: { escape: { dc: '', noDc: true, saves: [] } } }))).toEqual({
			dc: null,
		});
		expect(escapeOf(grab({ system: { escape: { dc: '', noDc: false, saves: [] } } }))).toBeNull();
	});

	it('reads an Escape with no DC as an Escape in the Lasts Until', () => {
		expect(
			effectLastsUntil({ system: { lastsUntil: [], escape: { dc: '', noDc: true } } }, null),
		).toBe('Until you Escape');
	});
});
