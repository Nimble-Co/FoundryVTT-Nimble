import { describe, expect, it } from 'vitest';
import { type FreeUseOffer, freeUseLine } from '../offerFreeUse.js';

const offer = (free: FreeUseOffer['free'], names = ['Vicious Mockery']): FreeUseOffer => ({
	holder: { uuid: 'Actor.bard', name: 'Bard' },
	items: names.map((name) => ({ identifier: name, name, img: null, uuid: null })),
	free,
	text: '',
	img: null,
});

describe('the line of a free use', () => {
	it('says "for free" for a use that spends no action', () => {
		const line = freeUseLine(offer({ of: [], reason: { key: 'reason' } }));

		expect(line.text).toEqual({
			key: 'NIMBLE.chat.freeUse.one',
			data: { item: 'Vicious Mockery' },
		});
	});

	it('says "as a reaction" for a reaction use', () => {
		const free = { of: [], reason: { key: 'reason' }, spendsAction: true, reaction: true };

		expect(freeUseLine(offer(free)).text).toEqual({
			key: 'NIMBLE.chat.freeUse.reactionOne',
			data: { item: 'Vicious Mockery' },
		});
		expect(freeUseLine(offer(free, ['Rage', 'Howl'])).text).toEqual({
			key: 'NIMBLE.chat.freeUse.reactionSeveral',
			data: { items: 'Rage, Howl' },
		});
	});

	it('says "for free" for a use that spends its actions but is not a reaction', () => {
		const free = { of: [], reason: { key: 'reason' }, spendsAction: true };

		expect(freeUseLine(offer(free)).text).toMatchObject({ key: 'NIMBLE.chat.freeUse.one' });
	});

	it('says "as a reaction" for a reaction cast of a spell the player chooses', () => {
		const free = { of: [], reason: { key: 'reason' }, spendsAction: true, reaction: true };
		const cantrip = { ...offer(free, []), spellTiers: { lowest: 0, highest: 0 } };
		const spell = { ...offer(free, []), spellTiers: { lowest: 1, highest: 2 } };

		expect(freeUseLine(cantrip).text).toEqual({ key: 'NIMBLE.chat.freeUse.reactionCantrip' });
		expect(freeUseLine(spell).text).toMatchObject({ key: 'NIMBLE.chat.freeUse.reactionSpell' });
	});
});
