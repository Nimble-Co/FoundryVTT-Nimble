import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SYSTEM_ID } from '#system';
import { ACTOR_TRANSFORM_PART_FLAG } from '#utils/actorTransformation/actorTransformPart.js';
import { UNUSABLE_REASON, type UnusableReason } from '#utils/actorTransformation/unusableReason.js';
import { wolfForm } from '../../../../tests/fixtures/actorTransformation.js';
import activeEffectDataModels from '../activeEffectDataModels.js';
import {
	CLOCKS,
	ESCAPE_SAVES,
	ESCAPE_SKILLS,
	EVENT_SUBJECTS,
	LASTS_UNTIL_EVENTS,
	LASTS_UNTIL_KINDS,
	LEGACY_CONDITION_EFFECT_TYPE,
	NIMBLE_EFFECT_TYPE,
	TIME_UNITS,
	TURN_BOUNDARIES,
	TURN_SPANS,
} from '../nimbleEffectChoices.js';
import { NimbleEffectData } from '../nimbleEffectDataModel.js';

interface Field {
	options: {
		required?: boolean;
		nullable?: boolean;
		blank?: boolean;
		initial?: unknown;
		choices?: string[];
		integer?: boolean;
		min?: number;
	};
	element?: Field;
	fields?: Record<string, Field>;
}

const fields = foundry.data.fields as unknown as Record<string, unknown>;
const hadAnyField = 'AnyField' in fields;

// The shared field mocks have no AnyField; the mirrored core `changes` schema needs one.
beforeAll(() => {
	if (!hadAnyField) {
		fields.AnyField = class AnyField {
			options: unknown;
			constructor(options?: unknown) {
				this.options = options ?? {};
			}
		};
	}
});

afterAll(() => {
	if (!hadAnyField) delete fields.AnyField;
});

function schema(): Record<string, Field> {
	return NimbleEffectData.defineSchema() as unknown as Record<string, Field>;
}

function readJson(path: string) {
	return JSON.parse(readFileSync(join(process.cwd(), path), 'utf-8'));
}

describe('Nimble effect data model', () => {
	it('keeps the core changes field that V14 verifies on every effect model', () => {
		const { changes } = schema();

		expect(Object.keys(changes.element?.fields ?? {})).toEqual([
			'key',
			'type',
			'value',
			'phase',
			'priority',
		]);
	});

	it('holds rules in the same shape as item rules', () => {
		const { rules } = schema();

		expect(rules.element?.options).toMatchObject({ required: true, nullable: false });
	});

	it('starts with no Lasts Until moments', () => {
		const { lastsUntil } = schema();

		expect(lastsUntil.options).toMatchObject({ required: true, nullable: false });
		expect((lastsUntil.options.initial as () => unknown)()).toEqual([]);
	});

	it('gives a moment its kind and the choices of each kind', () => {
		const moment = schema().lastsUntil.element?.fields ?? {};

		expect(moment.kind.options).toMatchObject({
			initial: 'turn',
			nullable: false,
			choices: [...LASTS_UNTIL_KINDS],
		});
		expect(moment.boundary.options.choices).toEqual([...TURN_BOUNDARIES]);
		expect(moment.clock.options.choices).toEqual([...CLOCKS]);
		expect(moment.span.options.choices).toEqual([...TURN_SPANS]);
		expect(moment.units.options.choices).toEqual([...TIME_UNITS]);
		expect(moment.who.options.choices).toEqual([...EVENT_SUBJECTS]);
		expect(moment.event.options.choices).toEqual([...LASTS_UNTIL_EVENTS]);
		expect(moment.value.options).toMatchObject({ integer: true, min: 1 });
	});

	it('leaves the fields of the other kinds empty', () => {
		const moment = schema().lastsUntil.element?.fields ?? {};

		for (const key of ['boundary', 'clock', 'span', 'value', 'units', 'who', 'event']) {
			expect(moment[key].options, key).toMatchObject({ nullable: true, initial: null });
		}
		expect(moment.effectName.options).toMatchObject({ nullable: false, initial: '' });
	});

	it('lists every event moment the spec names', () => {
		expect(LASTS_UNTIL_EVENTS).toEqual([
			'attack',
			'move',
			'castSpell',
			'takeDamage',
			'healed',
			'zeroHp',
			'die',
			'loseConcentration',
			'useAgain',
			'effectEnds',
			'nextRoll',
			'nextDamage',
			'nextSpell',
			'inactiveRound',
			'wounded',
			'chargeGained',
			'rest',
			'safeRest',
			'fieldRest',
			'combatEnd',
			'gain',
			'applyEffect',
			'tempHpGone',
		]);
	});

	it('has no escape DC and the STR and DEX saves by default', () => {
		const escapeFields = schema().escape.fields ?? {};

		expect(escapeFields.dc.options).toMatchObject({ blank: true, initial: '' });
		const saves = escapeFields.saves as unknown as {
			options: { initial: () => string[] };
			element: { options: { choices: string[] } };
		};
		expect(saves.options.initial()).toEqual(['strength', 'dexterity']);
		expect(saves.element.options.choices).toEqual([...ESCAPE_SAVES]);
	});

	it('has No DC off and no skills by default, so old effects keep their meaning', () => {
		const escapeFields = schema().escape.fields ?? {};

		expect(escapeFields.noDc.options).toMatchObject({ initial: false, nullable: false });
		const skills = escapeFields.skills as unknown as {
			options: { initial: () => string[] };
			element: { options: { choices: string[] } };
		};
		expect(skills.options.initial()).toEqual([]);
		expect(skills.element.options.choices).toEqual([...ESCAPE_SKILLS]);
	});

	it('offers the skill keys the system uses, in the order of their names', () => {
		expect([...ESCAPE_SKILLS].sort()).toEqual(Object.keys(CONFIG.NIMBLE.skills).sort());
		expect([...ESCAPE_SKILLS]).toEqual([...ESCAPE_SKILLS].sort());
	});

	it('offers the save keys the system uses', () => {
		const saveKeys = Object.keys(CONFIG.NIMBLE.savingThrows);

		expect([...ESCAPE_SAVES]).toEqual(saveKeys);
	});

	it('gives change values a form input, like core', () => {
		const changeFields = (
			schema().changes as unknown as {
				element: { fields: Record<string, { options: Record<string, unknown> }> };
			}
		).element.fields;

		expect(changeFields.value.options.serializable).toBe(true);
		expect(() => (changeFields.type.options.validate as (type: string) => true)('x')).toThrow();
		expect((changeFields.type.options.validate as (type: string) => true)('add')).toBe(true);
	});

	it('records no temp HP and is not minor by default', () => {
		const { tempHp, minor } = schema();

		expect(tempHp.options).toMatchObject({ nullable: true, initial: null, integer: true, min: 0 });
		expect(minor.options).toMatchObject({ nullable: false, initial: false });
	});

	it("reads the user's numbers at apply time by default, so old effects keep their meaning", () => {
		expect(schema().readsHolder.options).toMatchObject({
			required: true,
			nullable: false,
			initial: false,
		});
	});

	it('does not stack by default, so old effects keep their meaning', () => {
		const stackFields = schema().stacks.fields ?? {};

		expect(stackFields.on.options).toMatchObject({ nullable: false, initial: false });
		expect(stackFields.count.options).toMatchObject({ initial: 1, integer: true, min: 1 });
		expect(stackFields.at.options).toMatchObject({ nullable: true, initial: null, min: 2 });
		expect(stackFields.effectId.options).toMatchObject({ blank: true, initial: '' });
	});

	it('is a Form only when it has one, and then stores its creature and its look', () => {
		const { form } = schema();

		expect(form.options).toMatchObject({ nullable: true, initial: null });
		expect(Object.keys(form.fields?.creature.fields ?? {})).toEqual(['uuid', 'name']);
		const look = Object.entries(form.fields?.look.fields ?? {});
		expect(look.map(([part, { options }]) => [part, options.initial, options.choices])).toEqual([
			['name', 'own', ['own', 'form', 'both']],
			['art', 'form', ['own', 'form']],
			['vision', 'own', ['own', 'form']],
			['light', 'own', ['own', 'form']],
		]);
	});

	it("stores the creature's abilities that a Form gives, with Features and Actions by default", () => {
		const abilities = schema().form.fields?.abilities.fields ?? {};

		expect(Object.entries(abilities).map(([kind, { options }]) => [kind, options.initial])).toEqual(
			[
				['features', true],
				['actions', true],
				['bloodied', false],
				['lastStand', false],
				['actionCost', 1],
			],
		);
		expect(abilities.actionCost?.options).toMatchObject({ integer: true, min: 0 });
	});
});

describe('Nimble effect registration', () => {
	it('registers the Nimble type and keeps the legacy condition type loadable', () => {
		expect(activeEffectDataModels[NIMBLE_EFFECT_TYPE]).toBe(NimbleEffectData);
		expect(activeEffectDataModels[LEGACY_CONDITION_EFFECT_TYPE]).toBe(NimbleEffectData);
	});

	it('registers the models in CONFIG and makes the Nimble type the default', () => {
		const config = CONFIG.ActiveEffect as unknown as {
			dataModels: Record<string, unknown>;
			defaultType?: string;
		};

		expect(config.dataModels[NIMBLE_EFFECT_TYPE]).toBe(NimbleEffectData);
		expect(config.defaultType).toBe(NIMBLE_EFFECT_TYPE);
	});

	it('declares both types in the system manifest', () => {
		const manifest = readJson('public/system.json');

		expect(Object.keys(manifest.documentTypes.ActiveEffect).sort()).toEqual([
			LEGACY_CONDITION_EFFECT_TYPE,
			NIMBLE_EFFECT_TYPE,
		]);
	});

	it('has a type label for each type', () => {
		const lang = readJson('public/lang/en.json');

		expect(lang.TYPES.ActiveEffect[NIMBLE_EFFECT_TYPE]).toEqual(expect.any(String));
		expect(lang.TYPES.ActiveEffect[LEGACY_CONDITION_EFFECT_TYPE]).toEqual(expect.any(String));
	});
});

describe('the Form of a base actor, on its unlinked token', () => {
	const form = { creature: { name: 'Owl' } };
	const own = { _id: 'own', disabled: false, duration: { expired: false }, system: { form } };

	/** Undefined leaves it to core, which suppresses an expired effect. */
	function isSuppressed(id: string, actor: object, system: object = { form }) {
		const effect = Object.create(NimbleEffectData.prototype);
		Object.assign(effect, system, { parent: { id, parent: actor } });
		return (effect as { isSuppressed?: boolean }).isSuppressed;
	}
	const tokenActor = (...effects: object[]) => ({ token: { _source: { delta: { effects } } } });

	it('does nothing while the token has its own Form', () => {
		expect(isSuppressed('base', tokenActor(own))).toBe(true);
		expect(isSuppressed('own', tokenActor(own))).toBeUndefined();
	});

	it.each([
		['is off', { ...own, disabled: true }],
		['is expired', { ...own, duration: { expired: true } }],
		['is not a Form', { ...own, system: { form: null } }],
		['was removed', { _id: 'own', _tombstone: true }],
	])('applies while the own effect %s', (_state, effect) => {
		expect(isSuppressed('base', tokenActor(effect))).toBeUndefined();
	});

	it('applies on a token with no effects of its own, and on the actor', () => {
		expect(isSuppressed('base', { token: { _source: { delta: null } } })).toBeUndefined();
		expect(isSuppressed('base', { token: null })).toBeUndefined();
	});

	it('is the only effect that an own Form stops', () => {
		expect(isSuppressed('base', tokenActor(own), { form: null })).toBeUndefined();
	});
});

describe('a part of a Form that is not on', () => {
	const owl = (changes: object = {}) => ({
		id: 'owl',
		active: true,
		system: { form: { creature: { name: 'Owl' } } },
		...changes,
	});
	const partOf = (id: string) => ({ flags: { [SYSTEM_ID]: { [ACTOR_TRANSFORM_PART_FLAG]: id } } });
	const actor = (...effects: object[]) => ({ documentName: 'Actor', effects });

	/** An effect with these flags on `holder`. Undefined leaves it to core. */
	function isSuppressed(holder: object, flags: object = {}) {
		const effect = Object.create(NimbleEffectData.prototype);
		Object.assign(effect, { form: null, parent: { ...flags, parent: holder } });
		return (effect as { isSuppressed?: boolean }).isSuppressed;
	}

	it('applies while its Form is on', () => {
		expect(isSuppressed(actor(owl()), partOf('owl'))).toBeUndefined();
	});

	it.each([
		['is gone', actor()],
		['is off', actor(owl({ active: false }))],
		['is not a Form', actor(owl({ system: { form: null } }))],
	])('does nothing when its Form %s', (_state, holder) => {
		expect(isSuppressed(holder, partOf('owl'))).toBe(true);
	});

	it('does nothing when it is on an item of a Form that is gone', () => {
		const bite = { documentName: 'Item', ...partOf('owl'), actor: actor() };

		expect(isSuppressed(bite)).toBe(true);
		expect(isSuppressed({ ...bite, actor: actor(owl()) })).toBeUndefined();
	});

	it('is not a part when it has no link to a Form', () => {
		expect(isSuppressed(actor())).toBeUndefined();
		expect(isSuppressed({ documentName: 'Item', actor: actor() })).toBeUndefined();
	});
});

describe('an effect of an Unusable item', () => {
	const chainmail = (unusable?: UnusableReason | null) => ({
		id: 'chainmail',
		documentName: 'Item',
		type: 'object',
		system: { objectType: 'armor' },
		unusable,
		actor: { documentName: 'Actor', effects: [] },
	});

	/** An effect on `holder`. Undefined leaves it to core. */
	function isSuppressed(holder: object, transfer: boolean) {
		const effect = Object.create(NimbleEffectData.prototype);
		Object.assign(effect, { form: null, parent: { transfer, parent: holder } });
		return (effect as { isSuppressed?: boolean }).isSuppressed;
	}

	it('is off while the item is Unusable, when it is always on', () => {
		expect(isSuppressed(chainmail(UNUSABLE_REASON), true)).toBe(true);
	});

	it('applies again when the item is kept, or when there is no Form', () => {
		expect(isSuppressed(chainmail(null), true)).toBeUndefined();
		expect(isSuppressed(chainmail(), true)).toBeUndefined();
	});

	it('is not changed when it is not always on, as an effect that a use applies', () => {
		expect(isSuppressed(chainmail(UNUSABLE_REASON), false)).toBeUndefined();
	});

	it('is not changed on the actor, where effects that were already applied stay on', () => {
		expect(
			isSuppressed({ documentName: 'Actor', effects: [wolfForm({ armor: false })] }, true),
		).toBeUndefined();
	});
});
