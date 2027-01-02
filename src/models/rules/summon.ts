import {
	SUMMON_AT_CAP,
	SUMMON_BROUGHT_IN,
	SUMMON_COMMAND_MODES,
	SUMMON_CONTROLLERS,
	SUMMON_DISPOSITIONS,
	SUMMON_PRESENCES,
	SUMMON_SCENE_CHANGES,
	SUMMON_TURN_TIMINGS,
	SUMMON_UNCOMMANDED,
	SUMMONS_PATH,
	type SummonAtCap,
	type SummonBroughtIn,
	type SummonCommandMode,
	type SummonController,
	type SummonDefinition,
	type SummonDisposition,
	type SummonPresence,
	type SummonSceneChange,
	type SummonTurnTiming,
	type SummonUncommanded,
	type SummonUsePoolRule,
} from '../../utils/summons/summonRules.js';
import { momentSchema } from '../activeEffect/momentSchema.js';
import { withWidget } from './_widgetOption.js';
import { NimbleBaseRule } from './base.js';

/** A select whose options read "Ask the GM" when the feature states no answer. */
const unsetChoice = (choices: readonly string[], field: string) => {
	const { fields } = foundry.data;

	return new fields.StringField({
		required: true,
		nullable: true,
		initial: null,
		choices: () =>
			Object.fromEntries(choices.map((key) => [key, `NIMBLE.rules.summon.${field}.${key}`])),
		label: `NIMBLE.rules.summon.${field}.label`,
		hint: `NIMBLE.rules.summon.${field}.hint`,
	});
};

const unsetCount = (field: string, min: number) => {
	const { fields } = foundry.data;

	return new fields.NumberField({
		required: true,
		nullable: true,
		initial: null,
		integer: true,
		min,
		label: `NIMBLE.rules.summon.${field}.label`,
		hint: `NIMBLE.rules.summon.${field}.hint`,
	});
};

function schema() {
	const { fields } = foundry.data;

	return {
		creatureUuid: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: 'NIMBLE.rules.summon.creatureUuid.label',
				hint: 'NIMBLE.rules.summon.creatureUuid.hint',
				widget: 'documentUuid',
				documentTypes: ['Actor'],
			}),
		),
		presence: unsetChoice(SUMMON_PRESENCES, 'presence'),
		broughtIn: unsetChoice(SUMMON_BROUGHT_IN, 'broughtIn'),
		statedEnd: new fields.StringField({
			required: true,
			nullable: false,
			blank: true,
			initial: '',
			label: 'NIMBLE.rules.summon.statedEnd.label',
			hint: 'NIMBLE.rules.summon.statedEnd.hint',
		}),
		controlInCombat: unsetChoice(SUMMON_CONTROLLERS, 'controlInCombat'),
		controlOutOfCombat: unsetChoice(SUMMON_CONTROLLERS, 'controlOutOfCombat'),
		turnTiming: unsetChoice(SUMMON_TURN_TIMINGS, 'turnTiming'),
		deathSummonUuid: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: 'NIMBLE.rules.summon.deathSummonUuid.label',
				hint: 'NIMBLE.rules.summon.deathSummonUuid.hint',
				widget: 'documentUuid',
				documentTypes: ['Item'],
			}),
		),
		deathSummonCount: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: 'NIMBLE.rules.summon.deathSummonCount.label',
				hint: 'NIMBLE.rules.summon.deathSummonCount.hint',
				widget: 'formula',
			}),
		),
		deathSummonRange: unsetCount('deathSummonRange', 0),
		attackDicePerUpcast: unsetCount('attackDicePerUpcast', 0),
		commandMode: unsetChoice(SUMMON_COMMAND_MODES, 'commandMode'),
		commandCost: unsetCount('commandCost', 0),
		commandsPerTurn: unsetCount('commandsPerTurn', 1),
		actionsPerTurn: unsetCount('actionsPerTurn', 0),
		disposition: unsetChoice(SUMMON_DISPOSITIONS, 'disposition'),
		onSceneChange: unsetChoice(SUMMON_SCENE_CHANGES, 'onSceneChange'),
		whenUncommanded: unsetChoice(SUMMON_UNCOMMANDED, 'whenUncommanded'),
		maxActive: new fields.StringField(
			withWidget({
				required: true,
				nullable: false,
				blank: true,
				initial: '',
				label: 'NIMBLE.rules.summon.maxActive.label',
				hint: 'NIMBLE.rules.summon.maxActive.hint',
				widget: 'formula',
			}),
		),
		usePools: new fields.ArrayField(
			new fields.SchemaField({
				identifier: new fields.StringField({
					required: true,
					nullable: false,
					initial: '',
					label: 'NIMBLE.rules.summon.poolIdentifier',
				}),
				max: new fields.StringField(
					withWidget({
						required: true,
						nullable: false,
						initial: '1',
						widget: 'formula',
						label: 'NIMBLE.rules.summon.numberOfUses',
						hint: 'NIMBLE.rules.summon.numberOfUsesHint',
					}),
				),
				unit: new fields.StringField({
					required: true,
					nullable: false,
					initial: 'use',
					label: 'NIMBLE.rules.summon.unit',
					hint: 'NIMBLE.rules.summon.unitHint',
					choices: () => ({
						use: 'NIMBLE.rules.summon.perUse',
						attack: 'NIMBLE.rules.summon.perAttack',
						heal: 'NIMBLE.rules.summon.perHeal',
					}),
				}),
				dismissWhenEmpty: new fields.BooleanField({
					required: true,
					nullable: false,
					initial: false,
					label: 'NIMBLE.rules.summon.dismissWhenEmpty',
				}),
			}),
			{
				required: true,
				nullable: false,
				initial: () => [],
				label: 'NIMBLE.rules.summon.usePools',
				hint: 'NIMBLE.rules.summon.usePoolsHint',
			},
		),
		atCap: new fields.StringField({
			required: true,
			nullable: false,
			blank: false,
			initial: 'ask' satisfies SummonAtCap,
			choices: () =>
				Object.fromEntries(SUMMON_AT_CAP.map((key) => [key, `NIMBLE.rules.summon.atCap.${key}`])),
			label: 'NIMBLE.rules.summon.atCap.label',
			hint: 'NIMBLE.rules.summon.atCap.hint',
		}),
		endConditions: new fields.ArrayField(momentSchema(true), {
			required: true,
			nullable: false,
			initial: () => [],
			label: 'NIMBLE.rules.summon.endConditions.label',
			hint: 'NIMBLE.rules.summon.endConditions.hint',
		}),
		type: new fields.StringField({ required: true, nullable: false, initial: 'summon' }),
	};
}

declare namespace SummonRule {
	type Schema = NimbleBaseRule.Schema & ReturnType<typeof schema>;
}

/**
 * The rules one feature states about a creature it brings into play.
 *
 * Nimble publishes no general summoning rule, so this rule holds what the feature itself says and
 * nothing more. Every field starts unset, and an unset field stays a question for the table rather
 * than becoming a silent default.
 */
class SummonRule extends NimbleBaseRule<SummonRule.Schema> {
	static override group = 'grants';
	static override description = 'NIMBLE.rules.summon.description';
	static override icon = 'fa-solid fa-ghost';

	declare creatureUuid: string;
	declare presence: SummonPresence | null;
	declare broughtIn: SummonBroughtIn | null;
	declare statedEnd: string;
	declare controlInCombat: SummonController | null;
	declare controlOutOfCombat: SummonController | null;
	declare turnTiming: SummonTurnTiming | null;
	declare deathSummonUuid: string;
	declare deathSummonCount: string;
	declare deathSummonRange: number | null;
	declare attackDicePerUpcast: number | null;
	declare commandMode: SummonCommandMode | null;
	declare commandCost: number | null;
	declare commandsPerTurn: number | null;
	declare actionsPerTurn: number | null;
	declare disposition: SummonDisposition | null;
	declare onSceneChange: SummonSceneChange | null;
	declare whenUncommanded: SummonUncommanded | null;
	declare maxActive: string;
	declare usePools: Required<SummonUsePoolRule>[];
	declare atCap: SummonAtCap;

	static override defineSchema(): SummonRule.Schema {
		return {
			...NimbleBaseRule.defineSchema(),
			...schema(),
		};
	}

	override tooltipInfo(): string {
		return super.tooltipInfo(
			new Map([
				['creatureUuid', 'string'],
				['maxActive', 'string'],
				['atCap', 'string'],
			]),
		);
	}

	/** `maxActive` against this summoner, or null when the feature states no cap. */
	#resolveMax(): number | null {
		if (this.maxActive.trim() === '') return null;
		const resolved = Number(this.resolveFormula(this.maxActive));
		if (!Number.isFinite(resolved)) return null;
		return Math.max(0, Math.trunc(resolved));
	}

	override afterPrepareData(): void {
		if (!this.isOnActor) return;
		if (!this.test()) return;

		const item = this.parentDocument as { id?: string | null; img?: string | null };
		this.pushToActorSystemArray<SummonDefinition>(SUMMONS_PATH, {
			identifier: this.identifier ?? this.id ?? '',
			source: this.parentDocument.name ?? '',
			sourceId: typeof item.id === 'string' ? item.id : '',
			sourceImg: typeof item.img === 'string' ? item.img : '',
			creatureUuid: this.creatureUuid,
			resolvedMax: this.#resolveMax(),
			rules: {
				presence: this.presence,
				broughtIn: this.broughtIn,
				statedEnd: this.statedEnd,
				controlInCombat: this.controlInCombat,
				controlOutOfCombat: this.controlOutOfCombat,
				turnTiming: this.turnTiming,
				deathSummonUuid: this.deathSummonUuid,
				deathSummonCount: this.deathSummonCount,
				deathSummonRange: this.deathSummonRange,
				attackDicePerUpcast: this.attackDicePerUpcast,
				commandMode: this.commandMode,
				commandCost: this.commandCost,
				commandsPerTurn: this.commandsPerTurn,
				actionsPerTurn: this.actionsPerTurn,
				disposition: this.disposition,
				onSceneChange: this.onSceneChange,
				whenUncommanded: this.whenUncommanded,
				maxActive: this.maxActive,
				usePools: this.usePools,
				atCap: this.atCap,
				endConditions: [...this.endConditions] as SummonDefinition['rules']['endConditions'],
			},
		});
	}
}

export { SummonRule };
