import { describe, expect, it } from 'vitest';
import { isFieldShown } from '../isFieldShown.js';

const fieldWith = (options: object) =>
	({ options }) as unknown as foundry.data.fields.DataField.Any;

describe('isFieldShown', () => {
	it('gives showWhen the item type of the rule', () => {
		const field = fieldWith({
			showWhen: (_data: object, { itemType }: { itemType?: string }) => itemType === 'object',
		});

		expect(isFieldShown(field, {}, { itemType: 'object' })).toBe(true);
		expect(isFieldShown(field, {}, { itemType: 'feature' })).toBe(false);
	});

	it('keeps a call with no item type working', () => {
		const field = fieldWith({ showWhen: (data: { on?: boolean }) => data.on === true });

		expect(isFieldShown(field, { on: true })).toBe(true);
		expect(isFieldShown(field, { on: false })).toBe(false);
	});
});
