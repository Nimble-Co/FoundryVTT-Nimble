import { describe, expect, it } from 'vitest';
import { setUserIsGm, unidentifiedRing } from '../../../../../tests/fixtures/unidentifiedObject.ts';
import type { NimbleObjectItem } from '../../../../documents/item/object.js';
import prepareObjectTooltip from '../prepareObjectTooltip.js';

function tooltipOf(ring: ReturnType<typeof unidentifiedRing>) {
	return prepareObjectTooltip({ ...ring, getRollData: () => ({}) } as unknown as NimbleObjectItem);
}

describe('prepareObjectTooltip', () => {
	it('shows a player the unidentified description of an unidentified object', async () => {
		setUserIsGm(false);

		const tooltip = await tooltipOf(unidentifiedRing());

		expect(tooltip).toContain('A plain band.');
		expect(tooltip).not.toContain('You can fly.');
	});

	it('says that there is no description when the one it shows is empty', async () => {
		setUserIsGm(false);
		const ring = unidentifiedRing();
		ring.system.description.unidentified = '';

		expect(await tooltipOf(ring)).toContain('No description available.');
	});
});
