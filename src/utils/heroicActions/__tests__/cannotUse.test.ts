import { describe, expect, it } from 'vitest';
import { cannotUseReason } from '../cannotUse.js';

const actor = (cannotUse?: Array<{ actions: string[]; source: string }>) => ({
	system: cannotUse ? { cannotUse } : {},
});

describe('cannotUseReason', () => {
	it('names the item or effect that stops the action', () => {
		const held = actor([{ actions: ['defend', 'interpose'], source: 'Beast of Nightmares' }]);
		expect(cannotUseReason(held, ['defend'])).toBe('Beast of Nightmares: you cannot use Defend.');
	});

	it('gives the first stopped action of several', () => {
		const held = actor([{ actions: ['defend'], source: 'Heavy Chains' }]);
		expect(cannotUseReason(held, ['interpose', 'defend'])).toBe(
			'Heavy Chains: you cannot use Defend.',
		);
	});

	it('gives no reason for an action that no rule stops', () => {
		const held = actor([{ actions: ['defend'], source: 'Heavy Chains' }]);
		expect(cannotUseReason(held, ['interpose'])).toBeNull();
		expect(cannotUseReason(held, ['help', 'opportunityAttack'])).toBeNull();
	});

	it('reads a document through reactive, so a sheet or card updates when the rule goes', () => {
		const live = actor([{ actions: ['help'], source: 'Silenced' }]);
		expect(cannotUseReason({ system: {}, reactive: live }, ['help'])).toBe(
			'Silenced: you cannot use Help.',
		);
	});

	it('leaves out the rules of one Form when asked, and still reads the others', () => {
		const held = {
			system: {
				cannotUse: [
					{ actions: ['defend', 'interpose'], source: 'Beast of Nightmares', formId: 'nightmare' },
					{ actions: ['interpose'], source: 'Heavy Chains' },
				],
			},
		};
		expect(cannotUseReason(held, ['defend'], { exceptActorTransform: 'nightmare' })).toBeNull();
		expect(cannotUseReason(held, ['interpose'], { exceptActorTransform: 'nightmare' })).toBe(
			'Heavy Chains: you cannot use Interpose.',
		);
		expect(cannotUseReason(held, ['defend'], { exceptActorTransform: 'other' })).toBe(
			'Beast of Nightmares: you cannot use Defend.',
		);
	});

	it('gives no reason for a creature with no such rule, or no creature', () => {
		expect(cannotUseReason(actor(), ['defend'])).toBeNull();
		expect(cannotUseReason(null, ['defend'])).toBeNull();
	});
});
