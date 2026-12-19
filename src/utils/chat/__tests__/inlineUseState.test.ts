import { describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import {
	inlineUseClickSteps,
	inlineUseLeft,
	inlineUseSummary,
	inlineUseWaits,
	type UseParts,
	useItemName,
} from '../inlineUseState.js';

const node = (fields: Record<string, unknown>) => ({
	id: String(fields.id ?? fields.type),
	parentNode: null,
	parentContext: null,
	...fields,
});

const useWith = (effects: unknown[], extra: Record<string, any> = {}) => ({
	system: { targets: ['Scene.s.Token.goblin'], activation: { effects }, ...extra.system },
	flags: { [SYSTEM_ID]: { ...extra.flags } },
});

const W = 'NIMBLE.chat.events.inlineUse';

describe('inlineUseWaits', () => {
	it('waits while a damage, healing, target effect, Wound or End Conditions step has not been used', () => {
		expect(inlineUseWaits(useWith([node({ type: 'damage' })]))).toBe(true);
		expect(inlineUseWaits(useWith([node({ type: 'healing' })]))).toBe(true);
		expect(inlineUseWaits(useWith([node({ type: 'applyEffect', recipient: 'targets' })]))).toBe(
			true,
		);
		expect(inlineUseWaits(useWith([node({ type: 'wound', recipient: 'targets' })]))).toBe(true);
		expect(inlineUseWaits(useWith([node({ type: 'endConditions', recipient: 'targets' })]))).toBe(
			true,
		);
		expect(inlineUseWaits(useWith([node({ type: 'useItem', when: 'button', text: '' })]))).toBe(
			true,
		);
	});

	it('does not wait once each step was used, or for a step with nothing to click', () => {
		const effects = [
			node({ type: 'damage' }),
			node({ type: 'healing', id: 'heal' }),
			node({ type: 'applyEffect', id: 'fx', recipient: 'targets' }),
			node({ type: 'applyEffect', id: 'self', recipient: 'self' }),
			node({ type: 'note', text: 'Read me' }),
			node({ type: 'pool' }),
		];
		const used = useWith(effects, {
			system: {
				appliedDamage: { targets: [{ uuid: 'T', tokenName: 'Goblin', amount: 3 }] },
				appliedHealing: { heal: { healingType: 'healing', amount: 2, targets: [] } },
			},
			flags: { appliedEffects: { fx: [{ effectUuid: 'E', actorName: 'Goblin' }] } },
		});

		expect(inlineUseWaits(used)).toBe(false);
	});

	it('folds once the reader used one step, as a use such as Primordial Force offers several', () => {
		const effects = [
			node({ type: 'healing', id: 'temp' }),
			node({ type: 'damage' }),
			node({ type: 'applyEffect', id: 'wind', recipient: 'self', waitsForClick: true }),
		];
		const used = useWith(effects, {
			system: { appliedHealing: { temp: { healingType: 'tempHealing', amount: 3, targets: [] } } },
		});

		expect(inlineUseWaits(useWith(effects))).toBe(true);
		expect(inlineUseWaits(used)).toBe(false);
	});

	it('still waits when only a self effect that needs no click was applied', () => {
		const effects = [
			node({ type: 'applyEffect', id: 'rage', recipient: 'self' }),
			node({ type: 'damage' }),
		];
		const auto = useWith(effects, {
			flags: { appliedEffects: { rage: [{ effectUuid: 'E', actorName: 'Hero' }] } },
		});

		expect(inlineUseWaits(auto)).toBe(true);
	});

	it('waits while a self effect that waits for a click has not been applied, or a move is open', () => {
		expect(
			inlineUseWaits(
				useWith([node({ type: 'applyEffect', recipient: 'self', waitsForClick: true })]),
			),
		).toBe(true);
		expect(inlineUseWaits(useWith([], { system: { movementOffers: [{ state: 'open' }] } }))).toBe(
			true,
		);
		expect(inlineUseWaits(useWith([], { system: { movementOffers: [{ state: 'taken' }] } }))).toBe(
			false,
		);
	});

	it('waits with only a save step, as the targets roll their saves from it', () => {
		expect(inlineUseWaits(useWith([node({ type: 'savingThrow' })]))).toBe(true);
	});

	it('waits while its area is not placed', () => {
		const area = {
			system: {
				targets: [],
				activation: {
					effects: [],
					acquireTargetsFromTemplate: true,
					template: { shape: 'circle' },
				},
			},
		};
		expect(inlineUseWaits(area)).toBe(true);
	});
});

describe('inlineUseSummary', () => {
	it('says what the use did, in order: damage, healing, effects, Wounds, ended conditions', () => {
		const use = useWith([node({ type: 'applyEffect', id: 'fx', recipient: 'targets' })], {
			system: {
				appliedDamage: { targets: [{ uuid: 'T', tokenName: 'Goblin', amount: 3 }] },
				appliedHealing: {
					heal: {
						healingType: 'tempHealing',
						amount: 4,
						targets: [{ uuid: 'H', tokenName: 'Mig Sky 20' }],
					},
				},
			},
			flags: {
				appliedEffects: { fx: [{ effectUuid: 'E', actorName: 'Goblin' }] },
				appliedWounds: { w: { Actor_goblin: { actorName: 'Goblin', before: 0, after: 1 } } },
				endedConditions: { e: { Actor_goblin: { actorName: 'Goblin', ended: ['Prone'] } } },
			},
		});

		const summary = inlineUseSummary(use, { effectName: () => 'Shocked' });

		expect(summary).toEqual({
			key: `${W}.summary`,
			data: {
				list: {
					key: `${W}.list`,
					data: {
						first: {
							key: `${W}.list`,
							data: {
								first: {
									key: `${W}.list`,
									data: {
										first: {
											key: `${W}.list`,
											data: {
												first: { key: `${W}.damage`, data: { amount: 3, name: 'Goblin' } },
												second: { key: `${W}.tempHp`, data: { amount: 4, name: 'Mig Sky 20' } },
											},
										},
										second: { key: `${W}.effect`, data: { effect: 'Shocked', name: 'Goblin' } },
									},
								},
								second: { key: `${W}.wounds`, data: { name: 'Goblin' } },
							},
						},
						second: { key: `${W}.ended`, data: { effects: 'Prone', name: 'Goblin' } },
					},
				},
			},
		});
	});

	it('is null when the use did nothing yet', () => {
		expect(inlineUseSummary(useWith([node({ type: 'damage' })]))).toBeNull();
	});
});

describe('inlineUseLeft', () => {
	it('counts the steps, moves and area that wait for a click', () => {
		const use = useWith([node({ type: 'damage' }), node({ type: 'healing', id: 'heal' })], {
			system: { movementOffers: [{ state: 'open' }] },
		});
		expect(inlineUseLeft(use)).toBe(3);
	});

	it('does not count temp HP that an effect of the use gives, as that chip has nothing to click', () => {
		const effects = [
			node({ type: 'healing', id: 'temp', healingType: 'tempHealing', recipient: 'self' }),
			node({ type: 'applyEffect', id: 'form', recipient: 'self', tempHealingNodeId: 'temp' }),
		];
		const actorTransformApplied = useWith(effects, {
			flags: { appliedEffects: { form: [{ effectUuid: 'E', actorName: 'Tessa' }] } },
		});

		expect(inlineUseLeft(actorTransformApplied)).toBe(0);
		expect(inlineUseClickSteps(actorTransformApplied)).toEqual([]);
		expect(inlineUseWaits(actorTransformApplied)).toBe(false);
	});

	it('counts temp HP that an effect of the use gives through the effect, while that effect waits for a click', () => {
		const effects = [
			node({ type: 'healing', id: 'temp', healingType: 'tempHealing', recipient: 'targets' }),
			node({ type: 'applyEffect', id: 'fx', recipient: 'targets', tempHealingNodeId: 'temp' }),
		];

		expect(inlineUseLeft(useWith(effects))).toBe(1);
		expect(inlineUseClickSteps(useWith(effects)).map((step) => step.id)).toEqual(['fx']);
	});

	it('is 0 after the first click, and 0 for a use with nothing to click', () => {
		const used = useWith([node({ type: 'damage' }), node({ type: 'healing', id: 'heal' })], {
			system: { appliedHealing: { heal: { healingType: 'healing', amount: 2, targets: [] } } },
		});
		expect(inlineUseLeft(used)).toBe(0);
		expect(inlineUseLeft(useWith([node({ type: 'note', text: 'Read me' })]))).toBe(0);
	});
});

describe('parts of a use', () => {
	// The steps on the targets are the GM's; the user's temp HP, move and area are the player's.
	const parts: UseParts = {
		partOf: (step) => (['damage', 'applyEffect'].includes(step.type) ? 'gm' : 'p2'),
		areaPart: 'p2',
	};
	const effects = [
		node({ type: 'damage' }),
		node({ type: 'applyEffect', id: 'dazed', recipient: 'targets' }),
		node({ type: 'healing', id: 'temp' }),
		node({ type: 'move', id: 'step', recipient: 'self' }),
	];
	const offers = [{ nodeId: 'step', state: 'open' }];
	const playerClicked = useWith(effects, {
		system: {
			movementOffers: offers,
			appliedHealing: { temp: { healingType: 'tempHealing', amount: 3, targets: [] } },
		},
	});

	it('keeps the GM part waiting after the player clicks a step of their part', () => {
		expect(inlineUseWaits(playerClicked, parts)).toBe(true);
		expect(inlineUseLeft(playerClicked, parts)).toBe(2);
		expect(inlineUseClickSteps(playerClicked, parts).map((step) => step.id)).toEqual([
			'damage',
			'dazed',
		]);
	});

	it('keeps the player part waiting after the GM clicks a step of theirs', () => {
		const gmClicked = useWith(effects, {
			system: { movementOffers: offers },
			flags: { appliedEffects: { dazed: [{ effectUuid: 'E', actorName: 'Goblin' }] } },
		});
		expect(inlineUseLeft(gmClicked, parts)).toBe(2);
		expect(inlineUseClickSteps(gmClicked, parts).map((step) => step.id)).toEqual(['temp']);
	});

	it('folds a part when its move is taken, and is done when every part is done', () => {
		const moved = useWith(effects, {
			system: { movementOffers: [{ nodeId: 'step', state: 'taken' }] },
			flags: { appliedEffects: { dazed: [{ effectUuid: 'E', actorName: 'Goblin' }] } },
		});
		expect(inlineUseWaits(moved, parts)).toBe(false);
		expect(inlineUseLeft(moved, parts)).toBe(0);
	});

	it('counts the area in the part of the player of the use', () => {
		const area = useWith([node({ type: 'damage' })], {
			system: {
				targets: [],
				activation: {
					effects: [node({ type: 'damage' })],
					acquireTargetsFromTemplate: true,
					template: { shape: 'circle' },
				},
				appliedDamage: { targets: [{ uuid: 'T', tokenName: 'Goblin', amount: 3 }] },
			},
		});
		expect(inlineUseLeft(area, parts)).toBe(1);
		expect(inlineUseClickSteps(area, parts)).toEqual([]);
	});
});

describe('useItemName', () => {
	const name = { public: 'Ring of Flight', unidentified: 'Plain Ring' };

	it.each([
		['a spell', { spellName: 'Zap' }, 'Zap'],
		['a feature', { name: 'Rage' }, 'Rage'],
		['nothing, for a card with no name', { name: null }, ''],
		['an identified object', { name, isIdentified: true }, 'Ring of Flight'],
		['an unidentified object', { name, isIdentified: false }, 'Plain Ring'],
		[
			'an unidentified object with no unidentified name',
			{ name: { ...name, unidentified: '' }, isIdentified: false },
			'Ring of Flight',
		],
	])('gives the name of %s', (_case, system, expected) => {
		expect(useItemName(system)).toBe(expected);
	});
});
