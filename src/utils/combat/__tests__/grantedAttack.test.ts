import {
	createHeroicCharacter,
	createHeroicCombatant,
	resetHeroicGlobals,
	setHeroicCombat,
} from '../../../../tests/fixtures/heroicActions.js';
import { UNUSABLE_REASON, type UnusableReason } from '../../actorTransformation/unusableReason.js';

const rollUnarmedStrikeMock = vi.fn(async () => true);
const strikeUnarmedMock = vi.fn(async () => true);

// Setup loads these modules through game.ts, so a hoisted vi.mock would miss them.
let grantedAttack: typeof import('../grantedAttack.ts');

beforeAll(async () => {
	vi.resetModules();
	vi.doMock('../../heroicActions/unarmedStrike.js', () => ({
		rollUnarmedStrike: rollUnarmedStrikeMock,
		strikeUnarmed: strikeUnarmedMock,
	}));
	grantedAttack = await import('../grantedAttack.ts');
});

function weapon(id: string, options: { equipped?: boolean; attackType?: string } = {}) {
	return {
		id,
		uuid: `Actor.hero.Item.${id}`,
		name: id,
		type: 'object',
		system: {
			objectType: 'weapon',
			equipped: options.equipped ?? true,
			activation: {
				targets: { attackType: options.attackType ?? 'reach', distance: 1 },
				effects: [{ type: 'damage', formula: '1d8', damageType: 'slashing' }],
			},
		},
	};
}

function spell(id: string, tier: number) {
	return { id, uuid: `Actor.hero.Item.${id}`, name: id, type: 'spell', system: { tier } };
}

function hero(items: unknown[]) {
	const activateItem = vi.fn(async () => ({ id: 'card' }));
	const actor = createHeroicCharacter({ items, activateItem, system: {} });
	return { actor, activateItem };
}

const line = (options: Record<string, unknown> = {}) => ({
	sourceItemUuid: 'Item.granting',
	weaponKind: 'any' as const,
	allowsCantrips: false,
	free: false,
	spendsReaction: false,
	ignoresRushed: false,
	...options,
});

const names = (groups: ReturnType<typeof grantedAttack.grantedAttackGroups>) =>
	groups.map((group) => [group.label, group.choices.map((choice) => choice.name)]);

let restore: () => void;
beforeEach(() => {
	restore = resetHeroicGlobals();
	rollUnarmedStrikeMock.mockClear();
	strikeUnarmedMock.mockClear();
	// The granting feature is not found, as for a feature that was deleted.
	vi.stubGlobal('fromUuidSync', () => null);
});
afterEach(() => {
	vi.unstubAllGlobals();
	restore();
});

describe('the choices of a granted attack line', () => {
	it('lists the equipped weapons, then Unarmed Strike, in one group with no heading', () => {
		const { actor } = hero([weapon('Longsword')]);

		expect(names(grantedAttack.grantedAttackGroups(actor, line()))).toEqual([
			[null, ['Longsword', 'Unarmed Strike']],
		]);
	});

	it('leaves out the weapons that are not equipped', () => {
		const { actor } = hero([weapon('Longsword'), weapon('Shortbow', { equipped: false })]);

		expect(names(grantedAttack.grantedAttackGroups(actor, line()))).toEqual([
			[null, ['Longsword', 'Unarmed Strike']],
		]);
	});

	it('adds the cantrips of the recipient as a group when the line allows them, and heads the weapons', () => {
		const { actor } = hero([weapon('Longsword'), spell('Fire Bolt', 0), spell('Fireball', 3)]);

		expect(names(grantedAttack.grantedAttackGroups(actor, line({ allowsCantrips: true })))).toEqual(
			[
				['Equipped', ['Longsword', 'Unarmed Strike']],
				['Cantrips', ['Fire Bolt']],
			],
		);
		expect(names(grantedAttack.grantedAttackGroups(actor, line()))).toEqual([
			[null, ['Longsword', 'Unarmed Strike']],
		]);
	});

	it('lists only the cantrips when no weapon of the kind is equipped', () => {
		const { actor } = hero([
			weapon('Shortbow', { equipped: false, attackType: 'range' }),
			spell('Fire Bolt', 0),
		]);

		expect(
			names(
				grantedAttack.grantedAttackGroups(
					actor,
					line({ weaponKind: 'ranged', allowsCantrips: true }),
				),
			),
		).toEqual([['Cantrips', ['Fire Bolt']]]);
	});

	it('lists only the weapons of the kind of the line', () => {
		const { actor } = hero([weapon('Longsword'), weapon('Shortbow', { attackType: 'range' })]);

		expect(names(grantedAttack.grantedAttackGroups(actor, line({ weaponKind: 'ranged' })))).toEqual(
			[[null, ['Shortbow']]],
		);
		expect(
			names(grantedAttack.grantedAttackGroups(actor, line({ weaponKind: 'unarmed' }))),
		).toEqual([[null, ['Unarmed Strike']]]);
	});

	it('leaves out the Unusable cantrips of the recipient', () => {
		const fireBolt = {
			...spell('Fire Bolt', 0),
			unusable: UNUSABLE_REASON as UnusableReason | null,
		};
		const { actor } = hero([weapon('Longsword'), fireBolt]);

		expect(names(grantedAttack.grantedAttackGroups(actor, line({ allowsCantrips: true })))).toEqual(
			[[null, ['Longsword', 'Unarmed Strike']]],
		);

		fireBolt.unusable = null;
		expect(names(grantedAttack.grantedAttackGroups(actor, line({ allowsCantrips: true })))).toEqual(
			[
				['Equipped', ['Longsword', 'Unarmed Strike']],
				['Cantrips', ['Fire Bolt']],
			],
		);
	});

	it('has no choices when nothing fits', () => {
		const { actor } = hero([weapon('Longsword')]);
		Object.assign(actor, { type: 'npc' });

		expect(grantedAttack.grantedAttackGroups(actor, line({ weaponKind: 'ranged' }))).toEqual([]);
	});
});

describe('an attack from a granted attack line', () => {
	it('attacks with the chosen weapon through the granting feature, spending the action', async () => {
		const sword = weapon('Longsword');
		const { actor, activateItem } = hero([sword]);

		expect(await grantedAttack.makeGrantedAttack(actor, line(), sword.uuid)).toBe(true);

		expect(activateItem).toHaveBeenCalledWith('Longsword', { originUuid: 'Item.granting' });
	});

	it('spends no action when the line is free, and can ignore Rushed Attacks', async () => {
		const sword = weapon('Longsword');
		const { actor, activateItem } = hero([sword]);

		await grantedAttack.makeGrantedAttack(
			actor,
			line({ free: true, ignoresRushed: true }),
			sword.uuid,
		);

		expect(activateItem).toHaveBeenCalledWith('Longsword', {
			originUuid: 'Item.granting',
			skipActionDeduction: true,
			grantedFree: true,
			ignoresRushed: true,
		});
	});

	it('casts a cantrip for free through the granting feature', async () => {
		const bolt = spell('Fire Bolt', 0);
		const { actor, activateItem } = hero([bolt]);

		await grantedAttack.makeGrantedAttack(
			actor,
			line({ free: true, allowsCantrips: true }),
			bolt.uuid,
		);

		expect(activateItem).toHaveBeenCalledWith('Fire Bolt', {
			originUuid: 'Item.granting',
			skipActionDeduction: true,
			grantedFree: true,
		});
	});

	it('makes a free Unarmed Strike through the granting feature', async () => {
		const { actor } = hero([]);

		expect(
			await grantedAttack.makeGrantedAttack(actor, line({ free: true }), 'unarmedStrike'),
		).toBe(true);

		expect(rollUnarmedStrikeMock).toHaveBeenCalledWith(actor, {
			originUuid: 'Item.granting',
			free: true,
		});
		expect(strikeUnarmedMock).not.toHaveBeenCalled();
	});

	it('spends the action of an Unarmed Strike that is not free', async () => {
		const { actor } = hero([]);

		await grantedAttack.makeGrantedAttack(actor, line({ ignoresRushed: true }), 'unarmedStrike');

		expect(strikeUnarmedMock).toHaveBeenCalledWith(actor, {
			originUuid: 'Item.granting',
			ignoresRushed: true,
		});
	});

	it('spends the reaction in place of an action, after the attack', async () => {
		const sword = weapon('Longsword');
		const { actor, activateItem } = hero([sword]);
		const combatant = createHeroicCombatant(actor);
		const useHeroicReactions = vi.fn(async () => true);
		setHeroicCombat(combatant, { useHeroicReactions });

		expect(
			await grantedAttack.makeGrantedAttack(actor, line({ spendsReaction: true }), sword.uuid),
		).toBe(true);

		expect(activateItem).toHaveBeenCalledWith('Longsword', {
			originUuid: 'Item.granting',
			skipActionDeduction: true,
			rollMode: -1,
			opportunityAttack: true,
		});
		expect(useHeroicReactions).toHaveBeenCalledWith(combatant.id, ['opportunityAttack'], undefined);
	});

	it('makes an Unarmed Strike opportunity attack at disadvantage', async () => {
		const { actor } = hero([]);
		const combatant = createHeroicCombatant(actor);
		setHeroicCombat(combatant, { useHeroicReactions: vi.fn(async () => true) });

		await grantedAttack.makeGrantedAttack(actor, line({ spendsReaction: true }), 'unarmedStrike');

		expect(rollUnarmedStrikeMock).toHaveBeenCalledWith(actor, {
			originUuid: 'Item.granting',
			free: true,
			rollMode: -1,
			opportunityAttack: true,
		});
	});

	it('makes a free opportunity attack that spends neither an action nor the reaction', async () => {
		const sword = weapon('Longsword');
		const { actor, activateItem } = hero([sword]);
		const combatant = createHeroicCombatant(actor);
		const useHeroicReactions = vi.fn(async () => true);
		setHeroicCombat(combatant, { useHeroicReactions });

		expect(
			await grantedAttack.makeGrantedAttack(
				actor,
				line({ spendsReaction: true, free: true }),
				sword.uuid,
			),
		).toBe(true);

		expect(activateItem).toHaveBeenCalledWith('Longsword', {
			originUuid: 'Item.granting',
			skipActionDeduction: true,
			rollMode: -1,
			opportunityAttack: true,
		});
		expect(useHeroicReactions).not.toHaveBeenCalled();
	});

	describe('with extra targets for attacks through the granting feature', () => {
		function extraTargets(attackOrigin: string, source: string, reach: number) {
			return {
				type: 'extraTargets',
				extraTargetsFor: (origin: string | null | undefined) =>
					origin === attackOrigin ? { source, count: 1, reach } : null,
			};
		}

		beforeEach(() => {
			vi.stubGlobal(
				'fromUuidSync',
				vi.fn((uuid: string) =>
					uuid === 'Item.granting' ? { system: { identifier: 'flurry' } } : null,
				),
			);
		});
		afterEach(() => vi.unstubAllGlobals());

		function heroWithExtras(items: unknown[]) {
			const made = hero(items);
			Object.assign(made.actor, {
				rules: [
					extraTargets('flurry', 'Wide Reach', 2),
					extraTargets('flurry', 'Wider Reach', 4),
					extraTargets('other', 'Elsewhere', 1),
				],
			});
			return made;
		}

		it('counts the targets the attack can have, with the reach of each extra', () => {
			const { actor } = heroWithExtras([]);

			expect(grantedAttack.grantedAttackTargets(actor, line())).toEqual({
				count: 3,
				extras: [
					{ source: 'Wide Reach', count: 1, reach: 2 },
					{ source: 'Wider Reach', count: 1, reach: 4 },
				],
			});
			expect(grantedAttack.grantedAttackTargets(hero([]).actor, line())).toEqual({
				count: 1,
				extras: [],
			});
		});

		it('lets the extra targets share one attack with a weapon', async () => {
			const sword = weapon('Longsword');
			const { actor, activateItem } = heroWithExtras([sword]);

			await grantedAttack.makeGrantedAttack(actor, line({ free: true }), sword.uuid);

			expect(activateItem).toHaveBeenCalledWith('Longsword', {
				originUuid: 'Item.granting',
				sharedTargets: 3,
				skipActionDeduction: true,
				grantedFree: true,
			});
		});

		it('lets the extra targets share one Unarmed Strike', async () => {
			const { actor } = heroWithExtras([]);

			await grantedAttack.makeGrantedAttack(actor, line({ free: true }), 'unarmedStrike');

			expect(rollUnarmedStrikeMock).toHaveBeenCalledWith(actor, {
				originUuid: 'Item.granting',
				sharedTargets: 3,
				free: true,
			});
		});
	});

	it('is refused with the reason when the granting feature is Unusable now', async () => {
		const sword = weapon('Longsword');
		const { actor, activateItem } = hero([sword]);
		const granting = {
			uuid: 'Item.granting',
			name: 'Vicious Opportunist',
			type: 'feature',
			system: { featureType: 'class' },
			unusable: UNUSABLE_REASON as UnusableReason | null,
		};
		vi.stubGlobal('fromUuidSync', (uuid: string) => (uuid === granting.uuid ? granting : null));

		expect(await grantedAttack.makeGrantedAttack(actor, line(), sword.uuid)).toBe(false);

		expect(activateItem).not.toHaveBeenCalled();
		expect(ui.notifications?.warn).toHaveBeenCalledWith(
			'Vicious Opportunist: Unusable while transformed',
		);

		granting.unusable = null;
		await grantedAttack.makeGrantedAttack(actor, line(), sword.uuid);
		expect(activateItem).toHaveBeenCalled();
	});

	it('does nothing for a choice the recipient no longer has', async () => {
		const { actor, activateItem } = hero([]);

		expect(await grantedAttack.makeGrantedAttack(actor, line(), 'Actor.hero.Item.gone')).toBe(
			false,
		);
		expect(activateItem).not.toHaveBeenCalled();
	});
});
