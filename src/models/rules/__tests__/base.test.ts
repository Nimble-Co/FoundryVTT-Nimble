import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createItemRule } from '../../../../tests/fixtures/rules.js';
import { Predicate } from '../../../etc/Predicate.js';
import { AbilityBonusRule } from '../abilityBonus.js';
import { ArmorClassRule } from '../armorClass.js';
import { type FiredTrigger, NimbleBaseRule } from '../base.js';
import { DamageBonusRule } from '../damageBonus.js';
import { GrantMovementRule } from '../grantMovement.js';
import { SavingThrowRollModeRule } from '../savingThrowRollMode.js';
import { SkillRollModeRule } from '../skillRollMode.js';
import { SpeedBonusRule } from '../speedBonus.js';
import { TagsRule } from '../tags.js';

describe('NimbleBaseRule', () => {
	describe('appliesInPrePrepareData', () => {
		it('detects a prePrepareData implementation on an ad-hoc subclass', () => {
			class WithHook extends NimbleBaseRule {
				prePrepareData(): void {}
			}
			class WithoutHook extends NimbleBaseRule {}

			expect(WithHook.appliesInPrePrepareData).toBe(true);
			expect(WithoutHook.appliesInPrePrepareData).toBe(false);
		});

		it('reports true for rules that apply during prePrepareData', () => {
			expect(AbilityBonusRule.appliesInPrePrepareData).toBe(true);
			expect(SpeedBonusRule.appliesInPrePrepareData).toBe(true);
			expect(GrantMovementRule.appliesInPrePrepareData).toBe(true);
			expect(TagsRule.appliesInPrePrepareData).toBe(true);
		});

		it('reports false for rules that apply only after preparation', () => {
			expect(SavingThrowRollModeRule.appliesInPrePrepareData).toBe(false);
			expect(SkillRollModeRule.appliesInPrePrepareData).toBe(false);
			expect(ArmorClassRule.appliesInPrePrepareData).toBe(false);
			expect(DamageBonusRule.appliesInPrePrepareData).toBe(false);
		});
	});

	describe('appliesInPrePrepareDataFor', () => {
		it('defaults to the class-level answer for rules with no data-level override', () => {
			expect(AbilityBonusRule.appliesInPrePrepareDataFor({})).toBe(true);
			expect(DamageBonusRule.appliesInPrePrepareDataFor({})).toBe(false);
		});

		it('reports true only for numeric speedBonus values (formula applies after prep)', () => {
			expect(SpeedBonusRule.appliesInPrePrepareDataFor({ value: '2' })).toBe(true);
			expect(SpeedBonusRule.appliesInPrePrepareDataFor({ value: '-3' })).toBe(true);
			expect(SpeedBonusRule.appliesInPrePrepareDataFor({ value: '@abilities.dexterity.mod' })).toBe(
				false,
			);
			expect(SpeedBonusRule.appliesInPrePrepareDataFor({ value: '' })).toBe(false);
		});

		it('reports true only for numeric grantMovement speeds', () => {
			expect(GrantMovementRule.appliesInPrePrepareDataFor({ speed: '12' })).toBe(true);
			expect(
				GrantMovementRule.appliesInPrePrepareDataFor({ speed: '@attributes.movement.walk' }),
			).toBe(false);
		});
	});

	describe('the gate every rule shares', () => {
		const actor = { getDomain: () => new Set(['actor-tag']) };

		function gatedRule(
			options: {
				disabled?: boolean;
				predicate?: { size: number; test?: (d: Set<string>) => boolean };
			} = {},
		) {
			const rule = createItemRule(DamageBonusRule, 'damageBonus', { value: '1' }, actor, {
				predicate: options.predicate,
			});
			if (options.disabled) Object.assign(rule, { disabled: true });
			return rule;
		}

		it('applies with an empty predicate', () => {
			expect(gatedRule().appliesTo()).toBe(true);
		});

		it('does not apply when disabled, even with an empty predicate', () => {
			expect(gatedRule({ disabled: true }).appliesTo()).toBe(false);
		});

		it("tests the predicate against the actor's domain", () => {
			const seen: Set<string>[] = [];
			const rule = gatedRule({
				predicate: {
					size: 1,
					test: (domain) => {
						seen.push(domain);
						return domain.has('actor-tag');
					},
				},
			});

			expect(rule.appliesTo()).toBe(true);
			expect([...seen[0]]).toEqual(['actor-tag']);
		});

		it('tests the predicate against a passed domain in place of the actor domain', () => {
			const rule = gatedRule({ predicate: { size: 1, test: (domain) => domain.has('actor-tag') } });

			expect(rule.appliesTo(['roll-tag'])).toBe(false);
		});

		it('is on an actor only when its item is embedded', () => {
			const embedded = createItemRule(DamageBonusRule, 'damageBonus', {}, actor);
			const loose = createItemRule(DamageBonusRule, 'damageBonus', {}, actor, {
				isEmbedded: false,
			});

			expect(embedded.isOnActor).toBe(true);
			expect(loose.isOnActor).toBe(false);
		});

		it('is on an actor only when its Active Effect changes an actor', () => {
			function onEffect(target: unknown) {
				const rule = createItemRule(DamageBonusRule, 'damageBonus', {}, actor);
				const effect = { documentName: 'ActiveEffect', target };
				Object.defineProperty(rule, 'parent', { get: () => effect, configurable: true });
				return rule;
			}

			expect(onEffect(new Actor({ name: 'Goblin', type: 'npc' })).isOnActor).toBe(true);
			expect(onEffect({ documentName: 'Item' }).isOnActor).toBe(false);
		});
	});

	describe('late-predicate-key construction warning', () => {
		afterEach(() => {
			vi.restoreAllMocks();
		});

		function createRuleForWarning(
			RuleClass:
				| typeof AbilityBonusRule
				| typeof DamageBonusRule
				| typeof SpeedBonusRule
				| typeof GrantMovementRule,
			predicate: Record<string, unknown>,
			ruleId: string,
			source: Record<string, unknown> = {},
		) {
			const item = { uuid: `Item.${ruleId}`, name: 'Test Item', isEmbedded: true };
			const rule = new RuleClass(source as never, {
				parent: item as unknown as foundry.abstract.DataModel.Any,
				strict: false,
			}) as InstanceType<typeof RuleClass> & { id: string; type: string; label: string };

			rule.id = ruleId;
			rule.type = 'test';
			rule.label = 'Test Rule';
			// The mock DataModel constructor does not hydrate schema fields from the
			// source, so copy them on for the data-aware phase resolver to read.
			Object.assign(rule, source);

			Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
			Object.defineProperty(rule, 'predicate', {
				get: () => new Predicate(predicate as never),
				configurable: true,
			});
			return rule as unknown as { _warnOnLatePredicateKeys(): void };
		}

		it('warns once for an early-phase rule predicated on a late key', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const rule = createRuleForWarning(AbilityBonusRule, { strength: { min: 2 } }, 'warn-1');

			rule._warnOnLatePredicateKeys();
			rule._warnOnLatePredicateKeys();

			expect(warnSpy).toHaveBeenCalledTimes(1);
			expect(warnSpy.mock.calls[0][0]).toContain('strength');
		});

		it('dedupes across re-instantiations of the same rule content', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			// Same item uuid + predicate, fresh instances — simulates re-preparation
			createRuleForWarning(
				AbilityBonusRule,
				{ strength: { min: 2 } },
				'warn-dedupe',
			)._warnOnLatePredicateKeys();
			createRuleForWarning(
				AbilityBonusRule,
				{ strength: { min: 2 } },
				'warn-dedupe',
			)._warnOnLatePredicateKeys();

			expect(warnSpy).toHaveBeenCalledTimes(1);
		});

		it('does not warn for an after-phase rule with the same predicate', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const rule = createRuleForWarning(DamageBonusRule, { strength: { min: 2 } }, 'warn-2');

			rule._warnOnLatePredicateKeys();

			expect(warnSpy).not.toHaveBeenCalled();
		});

		it('does not warn for an early-phase rule predicated on early keys', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const rule = createRuleForWarning(AbilityBonusRule, { self: 'fullHp' }, 'warn-3');

			rule._warnOnLatePredicateKeys();

			expect(warnSpy).not.toHaveBeenCalled();
		});

		it('warns for a numeric speedBonus predicated on a late key', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const rule = createRuleForWarning(
				SpeedBonusRule,
				{ strength: { min: 2 } },
				'warn-speed-numeric',
				{ value: '2' },
			);

			rule._warnOnLatePredicateKeys();

			expect(warnSpy).toHaveBeenCalledTimes(1);
		});

		it('does not warn for a formula speedBonus predicated on a late key (applies after prep)', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const rule = createRuleForWarning(
				SpeedBonusRule,
				{ strength: { min: 2 } },
				'warn-speed-formula',
				{ value: '@abilities.dexterity.mod' },
			);

			rule._warnOnLatePredicateKeys();

			expect(warnSpy).not.toHaveBeenCalled();
		});
	});

	describe('unknown formula reference warning', () => {
		class FormulaRule extends NimbleBaseRule {
			resolve(formula: string) {
				return this.resolveFormula(formula);
			}
		}

		let rollData: Record<string, unknown>;

		function createRule(name: string, isOwner = true, withActor = true) {
			const actor = withActor ? { getRollData: () => rollData } : null;
			const item = { uuid: `Actor.a.Item.${name}`, name, isOwner, actor };
			const rule = new FormulaRule({} as never, {
				parent: item as unknown as foundry.abstract.DataModel.Any,
				strict: false,
			}) as FormulaRule & { type: string; label: string };
			rule.type = 'auraReach';
			rule.label = 'Aura';
			Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
			return rule;
		}

		const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

		beforeEach(() => {
			rollData = { auraReach: 2, abilities: { strength: { mod: 3 } } };
			vi.mocked(ui.notifications.warn).mockClear();
			vi.spyOn(console, 'warn').mockImplementation(() => {});
		});

		afterEach(() => {
			vi.restoreAllMocks();
		});

		it('warns the owner once about a reference the actor does not have', async () => {
			const rule = createRule('Typo Once');
			rule.resolve('@auraRech + 1');
			rule.resolve('@auraRech + 1');
			await flush();

			expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
			const message = String(vi.mocked(ui.notifications.warn).mock.calls[0]?.[0]);
			expect(message).toContain('Typo Once');
			expect(message).toContain('@auraRech');
		});

		it('does not warn when every reference resolves, also with braces', async () => {
			const rule = createRule('All Known');
			rule.resolve('@auraReach + @{abilities.strength.mod}');
			await flush();

			expect(ui.notifications.warn).not.toHaveBeenCalled();
		});

		it('does not warn when the reference exists once data preparation ends', async () => {
			const rule = createRule('Late Key');
			delete rollData.auraReach;
			rule.resolve('@auraReach');
			rollData.auraReach = 2;
			await flush();

			expect(ui.notifications.warn).not.toHaveBeenCalled();
		});

		it('tells only a user who owns the item', async () => {
			const rule = createRule('Not Owner', false);
			rule.resolve('@auraRech');
			await flush();

			expect(ui.notifications.warn).not.toHaveBeenCalled();
			expect(console.warn).toHaveBeenCalledTimes(1);
		});

		it('warns once for the copies of one item on unlinked tokens', async () => {
			const first = createRule('Token Copy');
			const second = createRule('Token Copy');
			Object.assign(second.parent as object, { uuid: 'Scene.s.Token.t.Actor.a.Item.copy' });
			first.resolve('@auraRech');
			second.resolve('@auraRech');
			await flush();

			expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
		});

		it('does not warn for an item with no actor', async () => {
			createRule('No Actor', true, false).resolve('@auraRech');
			await flush();

			expect(console.warn).not.toHaveBeenCalled();
		});
	});

	describe('stacks', () => {
		class FormulaRule extends NimbleBaseRule {
			resolve(formula: string) {
				return this.resolveFormula(formula);
			}
		}

		function ruleOn(parent: object) {
			const rule = new FormulaRule({} as never, {
				parent: parent as unknown as foundry.abstract.DataModel.Any,
				strict: false,
			}) as FormulaRule;
			Object.defineProperty(rule, 'parent', { get: () => parent, configurable: true });
			return rule;
		}

		const actor = { getRollData: () => ({ level: 2 }) };
		const effect = (stacks: object) =>
			ruleOn({ documentName: 'ActiveEffect', system: { stacks }, target: null, actor });

		it('is the count of a stacking effect, and 1 for any other parent', () => {
			expect(effect({ on: true, count: 3 }).stacks).toBe(3);
			expect(effect({ on: false, count: 3 }).stacks).toBe(1);
			expect(ruleOn({ uuid: 'Actor.a.Item.i', actor }).stacks).toBe(1);
		});

		it('is @stacks in a formula of the rule', () => {
			expect(effect({ on: true, count: 3 }).resolve('@stacks * 2')).toBe(6);
			expect(ruleOn({ uuid: 'Actor.a.Item.i', actor }).resolve('@stacks + @level')).toBe(3);
		});

		it('is in the roll data of the rule, for a formula that rolls later', () => {
			expect(effect({ on: true, count: 3 }).rollData()).toEqual({ stacks: 3 });
			expect(ruleOn({ uuid: 'Actor.a.Item.i', actor }).rollData()).toEqual({
				level: 2,
				stacks: 1,
			});
		});

		it('goes into a formula kept as text for another roll, and the rest stays', () => {
			const rule = effect({ on: true, count: 3 });
			expect(rule.withStacks('(@stacks)d6 + @level + @stacksBonus')).toBe(
				'(3)d6 + @level + @stacksBonus',
			);
		});
	});

	describe('schema', () => {
		it('defines the expected base fields inherited by every rule', () => {
			const schema = NimbleBaseRule.defineSchema();

			expect(schema).toHaveProperty('disabled');
			expect(schema).toHaveProperty('id');
			expect(schema).toHaveProperty('identifier');
			expect(schema).toHaveProperty('label');
			expect(schema).toHaveProperty('predicate');
			expect(schema).toHaveProperty('priority');
			expect(schema).toHaveProperty('suppressActivationCard');
		});

		it('defaults suppressActivationCard to auto with the expected choices', () => {
			const schema = NimbleBaseRule.defineSchema();
			const field = schema.suppressActivationCard as unknown as {
				initial: unknown;
				choices: string[];
			};

			expect(field.initial).toBe('auto');
			expect(field.choices).toEqual(['auto', 'always', 'never']);
		});
	});

	describe('suppressesActivationCard resolution', () => {
		class AutoFalseRule extends NimbleBaseRule {}

		class AutoTrueRule extends NimbleBaseRule {
			protected override _autoSuppressesActivationCard(): boolean {
				return true;
			}
		}

		function createRule(
			RuleClass: typeof AutoFalseRule | typeof AutoTrueRule,
			suppressActivationCard: string,
		) {
			const rule = new (RuleClass as any)(
				{ type: 'test', label: '', identifier: '', predicate: {} },
				{ strict: false },
			);
			(rule as any).suppressActivationCard = suppressActivationCard;
			return rule as NimbleBaseRule;
		}

		it('resolves `always` to true even when the auto branch is false', () => {
			expect(createRule(AutoFalseRule, 'always').suppressesActivationCard()).toBe(true);
		});

		it('resolves `never` to false even when the auto branch is true', () => {
			expect(createRule(AutoTrueRule, 'never').suppressesActivationCard()).toBe(false);
		});

		it('resolves `auto` to the rule class behavior', () => {
			expect(createRule(AutoFalseRule, 'auto').suppressesActivationCard()).toBe(false);
			expect(createRule(AutoTrueRule, 'auto').suppressesActivationCard()).toBe(true);
		});

		it('gates only the `auto` branch on automation being enabled', () => {
			const context = { automationEnabled: false };

			expect(createRule(AutoTrueRule, 'auto').suppressesActivationCard(context)).toBe(false);
			expect(createRule(AutoFalseRule, 'always').suppressesActivationCard(context)).toBe(true);
		});
	});

	describe('trigger table', () => {
		class TriggerRule extends NimbleBaseRule {
			declare triggers: readonly string[];
			fired: FiredTrigger[] = [];

			protected override usedTriggers(): readonly string[] {
				return this.triggers;
			}

			protected override async onTrigger(fired: FiredTrigger): Promise<void> {
				this.fired.push(fired);
			}
		}

		const actor = { name: 'Hero', type: 'character' };
		const other = { name: 'Goblin' };
		const item = { uuid: 'Actor.hero.Item.sword', isEmbedded: true, actor };

		function ruleWith(triggers: readonly string[]) {
			const rule = new TriggerRule({} as never, {
				parent: item as unknown as foundry.abstract.DataModel.Any,
				strict: false,
			});
			Object.defineProperty(rule, 'parent', { get: () => item, configurable: true });
			rule.triggers = triggers;
			return rule;
		}

		const triggersOf = (rule: TriggerRule) => rule.fired.map(({ trigger }) => trigger);

		it('calls the rule once when its trigger fires, with the context of the event', async () => {
			const rule = ruleWith(['onRest']);
			const context = { actor, restType: 'safe' };
			await rule.onRest(context as never);
			expect(rule.fired).toEqual([{ trigger: 'onRest', context }]);
		});

		it('maps each trigger to its event', async () => {
			const rule = ruleWith(['onTurnStart', 'onTurnEnd', 'onKill', 'onWound', 'onDying']);
			await rule.onTurnStart({ actor } as never);
			await rule.onTurnEnd({ actor } as never);
			await rule.onActorKilled({ actor } as never);
			await rule.onActorWounded({ actor } as never);
			await rule.onActorDying({ actor } as never);
			expect(triggersOf(rule)).toEqual([
				'onTurnStart',
				'onTurnEnd',
				'onKill',
				'onWound',
				'onDying',
			]);
		});

		it('does not fire for an event of another creature', async () => {
			const rule = ruleWith(['onTurnEnd', 'onCritReceived', 'onSpellCast']);
			await rule.onTurnEnd({ actor: other } as never);
			await rule.onAttackReceived({ targetActor: other, isCritical: true } as never);
			await rule.onItemActivated({ sourceActor: other, sourceItem: { type: 'spell' } } as never);
			expect(rule.fired).toEqual([]);
		});

		it('does not fire for a trigger the rule does not use', async () => {
			const rule = ruleWith(['onKill']);
			await rule.onRest({ actor } as never);
			await rule.onActorWounded({ actor } as never);
			expect(rule.fired).toEqual([]);
		});

		it('fires a crit received only for a crit, and a spell cast only for a spell', async () => {
			const rule = ruleWith(['onCritReceived', 'onSpellCast']);
			await rule.onAttackReceived({
				sourceActor: other,
				targetActor: actor,
				isCritical: false,
			} as never);
			await rule.onItemActivated({ sourceActor: actor, sourceItem: { type: 'feature' } } as never);
			expect(rule.fired).toEqual([]);
			await rule.onAttackReceived({
				sourceActor: other,
				targetActor: actor,
				isCritical: true,
			} as never);
			await rule.onItemActivated({ sourceActor: actor, sourceItem: { type: 'spell' } } as never);
			expect(triggersOf(rule)).toEqual(['onCritReceived', 'onSpellCast']);
		});

		it('fires a crit received only for a crit by an enemy', async () => {
			const rule = ruleWith(['onCritReceived']);
			const ally = { name: 'Friend', type: 'character' };
			await rule.onAttackReceived({
				sourceActor: ally,
				targetActor: actor,
				isCritical: true,
			} as never);
			expect(rule.fired).toEqual([]);
		});

		it('fires the use of the rule item only for that item', async () => {
			const rule = ruleWith(['onActivation']);
			await rule.onItemActivated({
				sourceActor: actor,
				sourceItem: { uuid: 'Item.other' },
			} as never);
			expect(rule.fired).toEqual([]);
			await rule.onItemActivated({ sourceActor: actor, sourceItem: { uuid: item.uuid } } as never);
			expect(triggersOf(rule)).toEqual(['onActivation']);
		});

		it('fires a trigger named twice only once', async () => {
			const rule = ruleWith(['onKill', 'onKill']);
			await rule.onActorKilled({ actor } as never);
			expect(triggersOf(rule)).toEqual(['onKill']);
		});

		it('ignores a trigger that the table does not know', async () => {
			const rule = ruleWith(['onHit', 'transformStart']);
			await rule.onItemActivated({ sourceActor: actor, sourceItem: null, card: null } as never);
			expect(rule.fired).toEqual([]);
		});
	});

	describe('class-level metadata', () => {
		it('defaults `group` to "unsorted" so the picker can flag unconfigured rules', () => {
			expect(NimbleBaseRule.group).toBe('unsorted');
		});

		it('defaults `description` to "" so the picker can flag missing copy', () => {
			expect(NimbleBaseRule.description).toBe('');
		});
	});
});
