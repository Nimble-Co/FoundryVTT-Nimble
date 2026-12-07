import { afterEach, describe, expect, it, vi } from 'vitest';
import { UseReceipt } from '../useReceipt.js';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('the receipt of a use', () => {
	it('gives back the last spend first', async () => {
		const order: string[] = [];
		const receipt = new UseReceipt(null);
		receipt.add(async () => order.push('cost'));
		receipt.add(async () => order.push('pool dice'));
		receipt.add(async () => order.push('concentration'));

		await receipt.giveBack();

		expect(order).toEqual(['concentration', 'pool dice', 'cost']);
	});

	it('still gives back the rest when one step fails, and reports the failure', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const given: string[] = [];
		const receipt = new UseReceipt(null);
		receipt.add(async () => given.push('cost'));
		receipt.add(async () => {
			throw new Error('pool gone');
		});

		await receipt.giveBack();

		expect(given).toEqual(['cost']);
		expect(error).toHaveBeenCalledTimes(1);
	});

	it('gives back each spend once', async () => {
		const step = vi.fn(async () => undefined);
		const receipt = new UseReceipt(null);
		receipt.add(step, null);

		await receipt.giveBack();
		await receipt.giveBack();

		expect(step).toHaveBeenCalledTimes(1);
	});
});
