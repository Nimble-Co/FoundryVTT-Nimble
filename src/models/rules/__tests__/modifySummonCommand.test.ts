import { expect, it } from 'vitest';
import { createItemRule } from '../../../../tests/fixtures/rules.js';
import { ModifySummonCommandRule } from '../modifySummonCommand.js';

it('publishes only enabled changes for a named summon on the owner', () => {
	const actor = { system: {}, getRollData: () => ({}), getDomain: () => new Set<string>() };
	const data = {
		summonIdentifier: 'wolves',
		dieFaces: 8,
		reachBonus: 2,
		sacrifice: true,
		label: 'Last bite',
		summonOnMaxUuid: 'Item.pack',
	};
	for (const [identifier, disabled] of [
		['wolves', false],
		['wolves', true],
		[' ', false],
	] as const) {
		const rule = createItemRule<ModifySummonCommandRule>(
			ModifySummonCommandRule,
			'modifySummonCommand',
			{ ...data, summonIdentifier: identifier },
			actor,
		);
		Object.assign(rule, { disabled });
		rule.afterPrepareData();
	}
	expect(actor.system).toMatchObject({
		summonCommandModifiers: [
			{
				summonIdentifier: 'wolves',
				dieFaces: 8,
				reachBonus: 2,
				sacrificeLabel: 'Last bite',
				summonOnMaxUuid: 'Item.pack',
			},
		],
	});
});
