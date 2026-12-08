import { afterEach, describe, expect, it, vi } from 'vitest';
import { setEffects, wolfForm } from '../../../../tests/fixtures/actorTransformation.js';
import { NimbleCharacter } from '../character.js';

const END_FIRST = 'End the transformation first.';

/** A hero at level 2 with a skill point move at a rest; `transformed` puts a Wolf Form on. */
function hero({ transformed = true } = {}) {
	const character = new NimbleCharacter({
		_id: 'actor-1',
		type: 'character',
		system: { attributes: { hp: { value: 10, max: 10, temp: 0 } } },
	} as never);
	const rest = {
		type: 'skillPointMove',
		points: 1,
		offersMoveOn: () => true,
		item: { name: 'Study', img: null, uuid: 'Item.study' },
	};
	const changed = Object.assign(character, {
		system: { levelUpHistory: [{ level: 2, grantedFeatureIds: [] }], skills: {} },
		items: Object.assign([], { get: () => undefined }),
		rules: [rest],
		update: vi.fn(async () => undefined),
		createEmbeddedDocuments: vi.fn(async () => []),
		deleteEmbeddedDocuments: vi.fn(async () => []),
		validateLevelHistory: vi.fn(async () => false),
		getMissingLevelSelections: vi.fn(async () => [{ level: 2 }]),
	});
	setEffects(changed, ...(transformed ? [wolfForm()] : []));
	return changed;
}

const warnings = () => vi.mocked(ui.notifications!.warn).mock.calls.map(([text]) => String(text));

afterEach(() => {
	vi.mocked(ui.notifications!.warn).mockClear();
});

describe('a hero in a Form', () => {
	it.each([
		['level up', 'triggerLevelUp'],
		['level down', 'triggerLevelDown'],
		['level correction', 'triggerLevelCorrection'],
	] as const)('refuses a %s with the reason, and changes nothing', async (_name, method) => {
		const character = hero();

		await character[method]();

		expect(warnings()).toEqual([END_FIRST]);
		expect(character.validateLevelHistory).not.toHaveBeenCalled();
		expect(character.getMissingLevelSelections).not.toHaveBeenCalled();
		expect(character.update).not.toHaveBeenCalled();
	});

	it('refuses an option change with the reason, and changes nothing', async () => {
		const character = hero();

		expect(await character.applyOptionSwap([], new Map(), new Map([['might', 1]]))).toBeNull();
		expect(warnings()).toEqual([END_FIRST]);
		expect(character.update).not.toHaveBeenCalled();
	});

	it('still offers its rest, with the reason in place of the option changes', async () => {
		expect(await hero().getOptionSwapOffer('safeRest')).toMatchObject({
			pools: [],
			blockedReason: END_FIRST,
		});
		expect(await hero({ transformed: false }).getOptionSwapOffer('safeRest')).toMatchObject({
			skillPoints: 1,
		});
	});
});
