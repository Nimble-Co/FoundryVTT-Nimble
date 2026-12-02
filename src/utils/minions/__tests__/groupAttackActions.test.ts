import { describe, expect, it } from 'vitest';
import { wolfForm } from '../../../../tests/fixtures/transformation.js';
import { groupAttackActions } from '../groupAttackActions.js';

const action = (id: string, name: string) => ({
	id,
	name,
	type: 'monsterFeature',
	system: { subtype: 'action' },
});

describe('the actions of a group attack', () => {
	it('are the monster actions of the actor', () => {
		const ogre = {
			items: [
				action('club', 'Club'),
				{ ...action('roar', 'Roar'), system: { subtype: 'feature' } },
				{ id: 'rope', name: 'Rope', type: 'object', system: {} },
			],
		};

		expect(groupAttackActions(ogre).map((item) => item.name)).toEqual(['Club']);
	});

	it('leave out an Unusable action', () => {
		const form = wolfForm({ monsterAbilities: false });
		form.system.form.keep.items.club = true;
		const ogre = { effects: [form], items: [action('club', 'Club'), action('bite', 'Bite')] };

		expect(groupAttackActions(ogre).map((item) => item.name)).toEqual(['Club']);
	});
});
