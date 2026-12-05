import { describe, expect, it } from 'vitest';
import { blankHero, heroContext } from '../../../../../tests/fixtures/actorSheets/heroFixtures.ts';
import { heroCoreTab } from '../heroCoreTab.ts';

describe('heroCoreTab', () => {
	it('gives each ability its check and its save, with a true minus sign', () => {
		const view = heroCoreTab(blankHero(), heroContext());

		expect(view.abilities.map((a) => a.key)).toEqual([
			'strength',
			'dexterity',
			'intelligence',
			'will',
		]);
		const intelligence = view.abilities[2];
		expect(intelligence.abbreviation).toBe('NIMBLE.abilityScoreAbbreviations.intelligence');
		expect(intelligence.check.mod).toBe('−1');
		expect(intelligence.check.intent).toEqual({
			kind: 'rollAbilityCheck',
			ability: 'intelligence',
		});
		expect(intelligence.check.label).toBe(
			'NIMBLE.prompts.rollAbilityCheckSpecific {"ability":"NIMBLE.abilityScores.intelligence"}',
		);
		expect(intelligence.save.mod).toBe('−1');
		expect(intelligence.save.intent).toEqual({ kind: 'rollSave', save: 'intelligence' });
	});

	it('marks the roll mode that rules give to a save and to a check', () => {
		const hero = blankHero({
			system: { abilities: { will: { mod: 0, defaultRollMode: 2 } } },
		});
		const view = heroCoreTab(hero, heroContext());

		const PARTS = 'NIMBLE.actorSheet.parts.rollMode';
		expect(view.abilities[0].save.rollMode).toEqual({
			value: 1,
			label: `${PARTS}.advantage {"count":"1"}`,
		});
		expect(view.abilities[2].save.rollMode).toEqual({
			value: -1,
			label: `${PARTS}.disadvantage {"count":"1"}`,
		});
		expect(view.abilities[3].check.rollMode).toEqual({
			value: 2,
			label: `${PARTS}.advantage {"count":"2"}`,
		});
		expect(view.abilities[1].check.rollMode).toBeNull();
	});

	it('lists the skills A to Z with their ability, roll mode and intent', () => {
		const hero = blankHero({
			system: { skills: { stealth: { mod: 2, defaultRollMode: -1 } } },
		});
		const view = heroCoreTab(hero, heroContext());

		expect(view.skills.map((s) => s.key)).toEqual([
			'arcana',
			'examination',
			'finesse',
			'influence',
			'insight',
			'lore',
			'might',
			'naturecraft',
			'perception',
			'stealth',
		]);
		const stealth = view.skills[9];
		expect(stealth).toMatchObject({
			name: 'NIMBLE.skills.stealth',
			ability: 'dexterity',
			abilityAbbreviation: 'NIMBLE.abilityScoreAbbreviations.dexterity',
			mod: '+2',
			rollMode: { value: -1 },
			label: 'NIMBLE.prompts.rollSkillCheckSpecific {"skill":"NIMBLE.skills.stealth"}',
			passive: null,
			intent: { kind: 'rollSkill', skill: 'stealth' },
		});
	});

	it('shows passive skill scores only behind their flag', () => {
		const view = heroCoreTab(blankHero({ flags: { showPassiveSkillScores: true } }), heroContext());

		expect(view.skills.find((s) => s.key === 'might')?.passive).toBe('12');
	});

	it('lists languages, proficiencies and damage defenses, each with its window', () => {
		const view = heroCoreTab(blankHero(), heroContext());

		const CORE = 'NIMBLE.actorSheet.hero.core';
		const row = (label: string, target: string, prompt: string) => [
			`${CORE}.${label}`,
			{ intent: { kind: 'configure', target }, label: `NIMBLE.prompts.${prompt}` },
		];
		expect(view.proficiencies.map((p) => [p.label, p.configure])).toEqual([
			row('languages', 'languages', 'configureLanguageProficiencies'),
			row('armor', 'armorProficiencies', 'configureArmorProficiencies'),
			row('weapons', 'weaponProficiencies', 'configureWeaponProficiencies'),
			row('damage', 'damageDefenses', 'configureDamageDefenses'),
		]);
		expect(view.proficiencies[0].value).toBe('Common');
		expect(view.proficiencies[1].value).toBe('NIMBLE.actorSheet.hero.core.none');
		expect(view.proficiencies[2].value).toBe('All STR Weapons');
		expect(view.proficiencies[3].value).toBe('NIMBLE.actorSheet.hero.core.none');
	});

	it('lists each kind of damage defense that the hero has', () => {
		const hero = blankHero({
			system: {
				attributes: { damageResistances: ['fire', 'cold'], damageImmunities: ['poison'] },
			},
		});
		const damage = heroCoreTab(hero, heroContext()).proficiencies[3];

		expect(damage.value).toBe(
			'NIMBLE.actorSheet.hero.core.defense {"label":"NIMBLE.npcDefenses.resistant","types":"Fire, Cold"}; ' +
				'NIMBLE.actorSheet.hero.core.defense {"label":"NIMBLE.npcDefenses.immune","types":"Poison"}',
		);
	});

	it('gives each movement type that the hero has a speed row, with the bonus at its own type', () => {
		const hero = blankHero({
			system: { attributes: { movement: { walk: 8, fly: 4, climb: 0, swim: 0, burrow: 0 } } },
			items: [
				{
					id: 'boots',
					uuid: 'Actor.blankHero00000001.Item.boots',
					name: 'Swift Boots',
					img: '',
					type: 'object',
					system: {},
					rules: [
						{
							id: 'r1',
							type: 'speedBonus',
							active: true,
							amount: 2,
							fields: { movementType: null },
						},
						{
							id: 'r2',
							type: 'speedBonus',
							active: false,
							amount: 9,
							fields: { movementType: 'fly' },
						},
					],
				},
			],
		});
		const view = heroCoreTab(hero, heroContext());

		expect(view.text.speed).toBe('NIMBLE.actorSheet.hero.core.speed');
		expect(view.text.configureMovement).toBe('NIMBLE.prompts.configureMovement');
		expect(view.speeds).toEqual([
			{
				type: 'walk',
				label: 'NIMBLE.movementTypes.walk',
				icon: 'fa-solid fa-person-walking',
				value: 8,
				note: 'NIMBLE.actorSheet.hero.core.speedNote {"amount":"+2","source":"Swift Boots"}',
			},
			{
				type: 'fly',
				label: 'NIMBLE.movementTypes.fly',
				icon: 'fa-solid fa-feather',
				value: 4,
				note: null,
			},
		]);
		expect(view.proficiencies.some((p) => p.label.endsWith('.speed'))).toBe(false);
	});

	it('leaves out the Speed bonus of an effect that is off because its item is Unusable in a Form', () => {
		const effect = (id: string, suppressed: boolean) => ({
			id,
			name: `Cloak ${id}`,
			img: '',
			disabled: false,
			suppressed,
			statuses: [],
			origin: null,
			itemId: 'cloak',
			temporary: false,
			duration: '',
			lastsUntil: '',
			sourceName: '',
			escape: null,
			description: '',
			poolsLost: [],
			rules: [
				{ id: 'r', type: 'speedBonus', active: true, amount: 2, fields: { movementType: null } },
			],
		});
		const hero = blankHero({ effects: [effect('off', true), effect('on', false)] as never });

		expect(heroCoreTab(hero, heroContext()).speeds[0].note).toBe(
			'NIMBLE.actorSheet.hero.core.speedNote {"amount":"+2","source":"Cloak on"}',
		);
	});

	it('adds a Conditions line only for condition immunities', () => {
		const none = heroCoreTab(blankHero(), heroContext());
		expect(none.proficiencies.some((p) => p.label.endsWith('.conditions'))).toBe(false);

		const hero = blankHero({ system: { conditionImmunities: ['prone', 'charmed'] } });
		const view = heroCoreTab(
			hero,
			heroContext({
				labels: {
					...heroContext().labels,
					conditions: { prone: 'Prone', charmed: 'Charmed' },
				},
			}),
		);
		const conditions = view.proficiencies.at(-1);
		expect(conditions?.label).toBe('NIMBLE.actorSheet.hero.core.conditions');
		expect(conditions?.value).toBe('Charmed, Prone');
		expect(conditions?.configure).toBeNull();
	});
});
