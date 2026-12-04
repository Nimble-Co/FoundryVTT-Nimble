import { describe, expect, it } from 'vitest';
import {
	allSteps,
	effectNamed,
	endOfAnyTurn,
	endOfHoldersCurrentTurn,
	endOfHoldersNextTurn,
	exactMoment,
	expectAtRoot,
	expectNineKeys,
	type Json,
	onEvent,
	readItem,
	rootSteps,
	rounds,
	rulesOfType,
	stepApplying,
} from '../../../../tests/fixtures/packContent.js';

const CF = 'packs/classFeatures/core';
const FILES = {
	blindingAura: `${CF}/oathsworn/sacred-decree/blinding-aura.json`,
	faceMe: `${CF}/oathsworn/oathsworn-subclasses/oath-of-refuge/face-me-foul-creature.json`,
	rhapsody: `${CF}/songweaver/lyrical-weaponry/rhapsody-of-the-normal.json`,
	songOfDomination: `${CF}/songweaver/lyrical-weaponry/song-of-domination.json`,
	fightPicker: `${CF}/songweaver/songweaver-subclasses/herald-of-snark/fight-picker.json`,
	oneWithShadows: `${CF}/shadowmancer/greater-invocations/one-with-shadows.json`,
	glacialResilience: `${CF}/shadowmancer/shadowmancer-subclasses/pact-of-the-abyssal-depths/glacial-resilience.json`,
	illuminateSoul: `${CF}/shepherd/sacred-graces/illuminate-soul.json`,
	assistMe: `${CF}/shepherd/sacred-graces/assist-me-my-friend.json`,
	beastshift: `${CF}/stormshifter/stormshifter-progression/beastshift.json`,
	beastOfNightmares: `${CF}/stormshifter/direbeast-form/beast-of-nightmares.json`,
	primordialForce: `${CF}/stormshifter/stormshifter-subclasses/circle-of-sky-and-storm/primordial-force.json`,
};

function expectOnFailedSave(item: Json, step: Json, saveId: string): void {
	expect(step.parentNode).toBe(saveId);
	expect(step.parentContext).toBe('failedSave');
	const save = rootSteps(item).find((node) => node.id === saveId) as Json;
	expect(save.type).toBe('savingThrow');
	expect((save.on.failedSave as Json[]).map((node) => node.id)).toContain(step.id);
}

/** An effect that only the Apply Effect step gives: not on the owner, nine keys per moment. */
function expectTimedEffect(effect: Json, ignore: string[] = []): void {
	expect(effect.transfer).toBe(false);
	expect(effect.type).toBe('nimble');
	expectNineKeys(effect, ignore);
}

/** A pool of 1 use on the item with its consumer, as Hold the Line! has. */
function expectUsePool(item: Json, identifier: string, triggers: string[]): void {
	const rules = item.system.rules as Json[];
	expect(rulesOfType(rules, 'chargePool')).toEqual([
		expect.objectContaining({
			identifier,
			scope: 'item',
			max: '1',
			recoveries: triggers.map((trigger) => ({ trigger, mode: 'refresh', value: '1' })),
		}),
	]);
	expect(rulesOfType(rules, 'chargeConsumer')).toEqual([
		expect.objectContaining({ poolIdentifier: identifier, poolScope: 'item', cost: '1' }),
	]);
}

describe('Blinding Aura', () => {
	const item = readItem(FILES.blindingAura);
	const effect = effectNamed(item, 'Blinded');

	it('Blinded lasts until the end of their next turn', () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual(['blinded']);
		expect(effect.system.lastsUntil).toEqual([exactMoment(endOfHoldersNextTurn)]);
	});

	it('applies to the targets at the root', () => {
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('targets');
		expectAtRoot(item, step);
	});

	it('is 1/Safe Rest', () => {
		expectUsePool(item, 'blinding-aura-use', ['safeRest']);
	});
});

describe('Face Me, Foul Creature!', () => {
	const item = readItem(FILES.faceMe);
	const effect = effectNamed(item, 'Taunted');

	it('Taunted lasts until the end of their next turn', () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual(['taunted']);
		expect(effect.system.lastsUntil).toEqual([exactMoment(endOfHoldersNextTurn)]);
	});

	it('is a Defend window tick only on a row with an Interpose, and gives the attacker Taunted', () => {
		const rules = rulesOfType(item.system.rules as Json[], 'defendOption');
		expect(rules).toEqual([
			expect.objectContaining({
				way: 'withDefend',
				attackDelivery: 'any',
				outcome: 'none',
				armorBonus: '',
				useReroll: false,
				alsoInterpose: true,
				attackerEffectId: effect._id,
				reminder: '',
				useItem: false,
				withInterpose: true,
				wholeRound: false,
				chargePoolIdentifier: '',
				actionCost: 0,
				manaCost: 0,
				woundCost: 0,
			}),
		]);
	});

	it('has no step of its own', () => {
		expect(rootSteps(item)).toEqual([]);
	});
});

describe('Rhapsody of the Normal', () => {
	const item = readItem(FILES.rhapsody);
	const effect = effectNamed(item, 'Rhapsody of the Normal');

	it('is a marker with the villager text until the end of their next turn', () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual([]);
		expect(effect.description).toContain('untrained average villager');
		expect(effect.description).toContain('attack once for 1d4 damage and move up to 6 spaces');
		expect(effect.system.lastsUntil).toEqual([exactMoment(endOfHoldersNextTurn)]);
	});

	it('applies to the targets at the root', () => {
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('targets');
		expectAtRoot(item, step);
	});

	it("spends a Songweaver's Inspiration charge", () => {
		const rules = item.system.rules as Json[];
		expect(rulesOfType(rules, 'chargeConsumer')).toEqual([
			expect.objectContaining({
				poolIdentifier: 'songweavers-inspiration',
				poolScope: 'item',
				cost: '1',
			}),
		]);
		expect(rulesOfType(rules, 'chargePool')).toEqual([]);
	});
});

describe('Song of Domination', () => {
	const item = readItem(FILES.songOfDomination);
	const effect = effectNamed(item, 'Song of Domination');
	const saves = allSteps(item).filter((node) => node.type === 'savingThrow');

	it('costs 2 actions', () => {
		expect(item.system.activation.cost).toEqual(
			expect.objectContaining({ type: 'action', quantity: 2, isReaction: false }),
		);
	});

	it('has one WIL save at the root with the hero DC', () => {
		expect(saves).toHaveLength(1);
		const save = saves[0] as Json;
		expect(save.savingThrowType).toBe('will');
		expect(save.saveType).toBeUndefined();
		expect(save.saveDC).toBe('');
		expectAtRoot(item, save);
	});

	it('the no-move marker lasts until the end of their next turn and comes only on creatures that fail the save', () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual([]);
		expect(effect.description).toBe('Cannot move on its next turn.');
		expect(effect.system.lastsUntil).toEqual([exactMoment(endOfHoldersNextTurn)]);
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('savers');
		expectOnFailedSave(item, step, (saves[0] as Json).id);
	});

	it('is 1/encounter', () => {
		expectUsePool(item, 'song-of-domination-use', ['encounterStart']);
	});
});

describe('Fight Picker', () => {
	const item = readItem(FILES.fightPicker);
	const effect = effectNamed(item, 'Fight Picker');

	it("the ally's taunt is a marker until the end of this creature's turn", () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual([]);
		expect(effect.description).toBe(
			"Taunted by the ally the Songweaver chose, until the end of this creature's turn.",
		);
		expect(effect.system.lastsUntil).toEqual([exactMoment(endOfHoldersCurrentTurn)]);
	});

	it('applies to the targets at the root', () => {
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('targets');
		expectAtRoot(item, step);
	});

	it('is 1/turn', () => {
		expectUsePool(item, 'fight-picker-use', ['onAnyTurnStart', 'encounterEnd']);
	});
});

describe('One with Shadows', () => {
	const item = readItem(FILES.oneWithShadows);
	const effect = effectNamed(item, 'Invisible');

	it('costs 1 action', () => {
		expect(item.system.activation.cost).toEqual(
			expect.objectContaining({ type: 'action', quantity: 1, isReaction: false }),
		);
	});

	it('Invisible lasts until you move or attack', () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual(['invisible']);
		expect(effect.system.lastsUntil).toEqual([
			exactMoment(onEvent('holder', 'move')),
			exactMoment(onEvent('holder', 'attack')),
		]);
	});

	it('applies to you at the root', () => {
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('self');
		expectAtRoot(item, step);
	});
});

describe('Glacial Resilience', () => {
	const item = readItem(FILES.glacialResilience);
	const effect = effectNamed(item, 'Glacial Resilience');
	const roots = rootSteps(item);

	it('is a reaction when you are attacked or would gain a condition', () => {
		expect(item.system.activation.cost).toEqual({
			details: 'whenever you are attacked or would gain a condition',
			quantity: 1,
			type: 'action',
			isReaction: true,
		});
	});

	it('ends all negative conditions on you', () => {
		expect(roots).toContainEqual(
			expect.objectContaining({
				type: 'endConditions',
				recipient: 'self',
				which: 'negative',
				conditions: [],
				parentContext: null,
				parentNode: null,
			}),
		);
	});

	it('gives you 10xLVL temp HP that the effect takes back at the end of your next turn', () => {
		const healing = roots.filter((node) => node.type === 'healing');
		expect(healing).toEqual([
			expect.objectContaining({
				healingType: 'tempHealing',
				formula: '10*@level',
				recipient: 'self',
				parentContext: null,
				parentNode: null,
			}),
		]);
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual([]);
		expect(effect.system.lastsUntil).toEqual([exactMoment(endOfHoldersNextTurn)]);
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('self');
		expect(step.tempHealingNodeId).toBe((healing[0] as Json).id);
		expectAtRoot(item, step);
	});

	it('is 1/Safe Rest', () => {
		expectUsePool(item, 'glacial-resilience-use', ['safeRest']);
	});
});

describe('Illuminate Soul', () => {
	const item = readItem(FILES.illuminateSoul);

	it.each([
		['Illuminate Soul (advantage)', 1],
		['Illuminate Soul (disadvantage)', -1],
	])('%s: attacks against them for 1 round, a step for the targets at the root', (name, value) => {
		const effect = effectNamed(item, name);
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual([]);
		expect(effect.system.lastsUntil).toEqual([exactMoment(rounds(1))]);
		expect(effect.system.rules).toEqual([
			expect.objectContaining({
				type: 'heldRoll',
				heldKind: 'advantage',
				value,
				whichRoll: 'attacksOnHolder',
				usedUp: false,
			}),
		]);
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('targets');
		expectAtRoot(item, step);
	});

	it('can be used WIL times per Safe Rest', () => {
		const rules = item.system.rules as Json[];
		expect(rulesOfType(rules, 'chargePool')).toEqual([
			expect.objectContaining({
				identifier: 'illuminate-soul',
				max: 'max(@will, 0)',
				recoveries: [expect.objectContaining({ trigger: 'safeRest', mode: 'refresh' })],
			}),
		]);
		const pool = rulesOfType(rules, 'chargePool')[0] as Json;
		expect(rulesOfType(rules, 'chargeConsumer')).toEqual([
			expect.objectContaining({
				poolIdentifier: 'illuminate-soul',
				poolScope: pool.scope,
				cost: '1',
			}),
		]);
	});
});

describe('Assist Me, My Friend!', () => {
	const item = readItem(FILES.assistMe);

	it("offers the Lifebinding Spirit's damage on a melee attack, unticked", () => {
		expect(item.system.rules).toEqual([
			expect.objectContaining({ type: 'chargePool' }),
			expect.objectContaining({
				type: 'conditionalBonus',
				advantage: 0,
				damageOfItem: 'lifebinding-spirit',
				startsChosen: false,
				delivery: 'melee',
				source: 'any',
				doubleFor: [],
				targetCondition: {},
				damageBonus: '',
				damageType: '',
			}),
		]);
	});
});

describe('Beastshift', () => {
	const item = readItem(FILES.beastshift);
	const effect = effectNamed(item, 'Beastshift');

	it('the form lasts until you drop to 0 HP, cast a spell, or take damage while Tiny', () => {
		expectTimedEffect(effect, ['predicate']);
		expect(effect.statuses).toEqual([]);
		expect(effect.description).toBe(
			'You are a harmless beast (squirrel, pigeon, etc.) and can speak with animals.',
		);
		expect(effect.system.lastsUntil).toEqual([
			exactMoment(onEvent('holder', 'zeroHp')),
			exactMoment(onEvent('holder', 'castSpell')),
			exactMoment(onEvent('holder', 'takeDamage', { predicate: { 'self:size': 'tiny' } })),
		]);
	});

	it('applies to you at the root', () => {
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('self');
		expectAtRoot(item, step);
	});

	it('keeps its DEX charges', () => {
		const rules = item.system.rules as Json[];
		expect(rulesOfType(rules, 'chargePool')).toEqual([
			expect.objectContaining({ identifier: 'beastshift', max: 'max(@dexterity, 0)' }),
		]);
		expect(rulesOfType(rules, 'chargeConsumer')).toEqual([
			expect.objectContaining({ poolIdentifier: 'beastshift', cost: '1' }),
		]);
	});
});

describe('Beast of Nightmares', () => {
	const item = readItem(FILES.beastOfNightmares);
	const effect = effectNamed(item, 'Silent But Deadly');

	it('is a marker until you attack, drop to 0 HP, cast a spell or take any damage (Tiny beast)', () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual([]);
		expect(effect.description).toBe(
			'Attackers cannot target you until you become conspicuous (for example, seen transforming or attacking).',
		);
		expect(effect.system.lastsUntil).toEqual([
			exactMoment(onEvent('holder', 'attack')),
			exactMoment(onEvent('holder', 'zeroHp')),
			exactMoment(onEvent('holder', 'castSpell')),
			exactMoment(onEvent('holder', 'takeDamage')),
		]);
	});

	it('applies to you at the root', () => {
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('self');
		expectAtRoot(item, step);
	});
});

describe('Primordial Force', () => {
	const item = readItem(FILES.primordialForce);
	const effect = effectNamed(item, 'Primordial Force: Wind');
	const roots = rootSteps(item);

	it('is used for free when you spend 2 or more mana on a spell', () => {
		expect(item.system.rules).toEqual([
			expect.objectContaining({
				type: 'useItemFree',
				itemIdentifier: 'primordial-force',
				triggers: ['onSpellCast'],
				manaAtLeast: 2,
				freeOf: ['uses', 'mana'],
			}),
		]);
	});

	it('Ice: you gain WIL temp HP only on a click', () => {
		expect(roots).toContainEqual(
			expect.objectContaining({
				type: 'healing',
				healingType: 'tempHealing',
				formula: '@will',
				recipient: 'self',
				waitsForClick: true,
			}),
		);
	});

	it('Lightning: WIL extra damage with no type that cannot crit or miss', () => {
		const damage = roots.filter((node) => node.type === 'damage');
		expect(damage).toEqual([
			expect.objectContaining({
				formula: '@will',
				damageType: '',
				canCrit: false,
				canMiss: false,
			}),
		]);
		expect((damage[0] as Json).on.hit).toEqual([
			expect.objectContaining({ type: 'damageOutcome', outcome: 'fullDamage' }),
		]);
	});

	it('Radiant: heals a target WIL HP', () => {
		const heals = roots.filter((node) => node.type === 'healing' && node.healingType === 'healing');
		expect(heals).toEqual([expect.objectContaining({ formula: '@will' })]);
		expect((heals[0] as Json).recipient).toBeUndefined();
	});

	it('Wind: a fly speed for the turn, applied to you only on a click', () => {
		expectTimedEffect(effect);
		expect(effect.statuses).toEqual([]);
		expect(effect.system.lastsUntil).toEqual([exactMoment(endOfAnyTurn)]);
		expect(effect.system.rules).toEqual([
			expect.objectContaining({
				type: 'grantMovement',
				mode: 'fly',
				speed: '@attributes.movement.walk',
			}),
		]);
		const step = stepApplying(item, effect._id);
		expect(step.recipient).toBe('self');
		expect(step.waitsForClick).toBe(true);
		expectAtRoot(item, step);
	});

	it('Wind: you move up to 6 spaces for free, given by the Wind effect', () => {
		const move = roots.find((node) => node.type === 'move') as Json;
		expect(move).toEqual(
			expect.objectContaining({
				kind: 'free',
				recipient: 'self',
				distance: '6',
				upTo: true,
				direction: 'any',
				parentContext: null,
				parentNode: null,
			}),
		);
		expect(move.waitsForClick).toBeUndefined();
		expect(stepApplying(item, effect._id).moveNodeId).toBe(move.id);
	});
});
