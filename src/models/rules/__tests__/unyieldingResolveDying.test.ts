import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type MomentSubject, momentReached } from '#utils/lastsUntil/momentReached.js';
import calculateRollMode from '#utils/rolls/calculateRollMode.js';
import { type Json, readItem, rulesOfType } from '../../../../tests/fixtures/packContent.js';
import { Predicate } from '../../../etc/Predicate.js';
import { ApplyConditionRule } from '../applyCondition.js';

const RESOLVE = readItem(
	'packs/classFeatures/core/zephyr/zephyr-progression/unyielding-resolve.json',
);
const [SOURCE] = rulesOfType(RESOLVE.system.rules, 'applyCondition');

interface Zephyr {
	isOwner: boolean;
	uuid: string;
	statuses: Set<string>;
	effects: Json[];
	getDomain: () => Set<string>;
	getRollData: () => Record<string, unknown>;
	deleteEmbeddedDocuments: (type: string, ids: string[]) => Promise<void>;
}

function zephyr(level: number): Zephyr {
	const actor: Zephyr = {
		isOwner: true,
		uuid: 'Actor.Zephyr',
		statuses: new Set(),
		effects: [],
		getDomain: () => new Set([`level:${level}`]),
		getRollData: () => ({}),
		deleteEmbeddedDocuments: async (_type, ids) => {
			actor.effects = actor.effects.filter((effect) => !ids.includes(effect.id));
		},
	};
	return actor;
}

function shippedRule(actor: Zephyr) {
	const item = {
		actor,
		isEmbedded: true,
		name: RESOLVE.name,
		uuid: 'Actor.Zephyr.Item.resolve',
		getDomain: () => new Set<string>(),
		effects: new Map(
			(RESOLVE.effects as Json[]).map((effect) => [
				effect._id,
				{ transfer: effect.transfer, toObject: () => structuredClone(effect) },
			]),
		),
	};
	const rule = new ApplyConditionRule(SOURCE as never, { parent: item, strict: false } as never);
	Object.assign(rule, { ...SOURCE });
	Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
	Object.defineProperty(rule, 'predicate', {
		get: () => new Predicate(SOURCE.predicate),
		configurable: true,
	});
	return rule;
}

async function startsDying(actor: Zephyr) {
	await shippedRule(actor).onActorDying({ actor: actor as never, source: null });
}

/** The save's roll mode, with each held "add" change put in, as core does. */
function saveMode(actor: Zephyr, save: string): number {
	const added = actor.effects
		.flatMap((effect) => effect.system.changes as Json[])
		.filter((change) => change.type === 'add')
		.filter((change) => change.key === `system.savingThrows.${save}.defaultRollMode`)
		.reduce((sum, change) => sum + Number(change.value), 0);
	return calculateRollMode(added);
}

function fire(actor: Zephyr, event: 'healed' | 'attack') {
	const subject = { holder: actor, source: actor, held: null, origin: null } as MomentSubject;
	actor.effects = actor.effects.filter(
		(effect) =>
			!(effect.system.lastsUntil as Json[]).some((moment) =>
				momentReached(moment as never, subject, { type: 'event', event, actor }),
			),
	);
}

describe('Unyielding Resolve while Dying', () => {
	beforeEach(() => {
		vi.stubGlobal('game', { ...game, user: { id: 'gm', isGM: true } });
		vi.stubGlobal('fromUuid', async () => null);
		vi.stubGlobal('CONFIG', {
			...CONFIG,
			ActiveEffect: {
				documentClass: {
					getEffectStart: () => ({ time: 0 }),
					create: async (data: Json, { parent }: { parent: Zephyr }) => {
						const effect = { ...data, id: `held-${parent.effects.length}`, uuid: 'held' };
						parent.effects.push(effect);
						return effect;
					},
				},
			},
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('gives advantage on STR saves only, and the normal mode again after a heal', async () => {
		const actor = zephyr(17);
		expect(saveMode(actor, 'strength')).toBe(0);

		await startsDying(actor);
		expect(saveMode(actor, 'strength')).toBe(1);
		for (const save of ['dexterity', 'intelligence', 'will']) expect(saveMode(actor, save)).toBe(0);

		fire(actor, 'attack');
		expect(saveMode(actor, 'strength')).toBe(1);

		fire(actor, 'healed');
		expect(saveMode(actor, 'strength')).toBe(0);
	});

	it('gives nothing before level 17', async () => {
		const actor = zephyr(16);
		await startsDying(actor);
		expect(actor.effects).toEqual([]);
	});
});
