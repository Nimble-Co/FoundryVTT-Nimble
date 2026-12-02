import { describe, expect, it } from 'vitest';
import { standInCreature, standInOwl } from '../../../../../tests/fixtures/transformation.js';
import { startTransformation } from '../../../../utils/transformation/startTransformation.js';
import { sheetForm } from '../sheetForm.ts';

const SPEEDS = { walk: 0, fly: 0, swim: 0, climb: 0, burrow: 0 };

function hero() {
	return standInCreature({ system: { attributes: { movement: { ...SPEEDS, walk: 7 } } } });
}

function owl() {
	return standInOwl({
		system: { attributes: { armor: 'none', movement: { ...SPEEDS, walk: 2, fly: 10 } } },
	});
}

/** The Form as the sheet of this actor reads it now. */
function formOnSheet(actor: ReturnType<typeof hero>) {
	const { attributes } = actor.numbers() as { attributes: { movement: Record<string, number> } };
	return sheetForm({ ...actor, isOwner: true }, attributes.movement);
}

describe('the Form on a sheet', () => {
	it("names no Speed as the creature's when the Speeds are kept", async () => {
		const tessa = hero();

		await startTransformation(tessa, { creature: owl() });

		expect(formOnSheet(tessa)).toEqual({
			id: tessa.effects.find((effect) => effect.system.form)?.id,
			name: 'Owl',
			canEnd: true,
			endable: true,
			givenSpeeds: [],
			unarmedStrikeUnusable: false,
		});
	});

	it('says when the Form keeps no Unarmed Strike', async () => {
		const tessa = hero();

		await startTransformation(tessa, {
			creature: owl(),
			keep: { groups: { unarmedStrike: false } },
		});

		expect(formOnSheet(tessa)?.unarmedStrikeUnusable).toBe(true);
	});

	it("names each Speed that is the creature's number", async () => {
		const tessa = hero();
		const kira = hero();

		await startTransformation(tessa, { creature: owl(), numbers: { speeds: 'form' } });
		await startTransformation(kira, { creature: owl(), numbers: { speeds: 'higher' } });

		expect(formOnSheet(tessa)?.givenSpeeds).toEqual(['walk', 'fly', 'swim', 'climb', 'burrow']);
		expect(formOnSheet(kira)?.givenSpeeds).toEqual(['fly']);
	});
});
